// dsh-webhook-notifier — host half
// Sends webhook notifications on configurable trigger scenarios:
//   turnComplete / approvalRequest / userQuestion / agentError / agentRunning
// Config is managed via DSH settings (schemastery schema).
// Logs are kept in memory and exposed via a REST endpoint.

import Schema from "@deepseek-ai/schemastery"

export const name = "dsh-webhook-notifier"
export const inject = ["settings"]

const NS = "webhook-notifier"
const LOG_CAP = 100
const logs = []

// ── schemastery schema ──────────────────────────────────────────
const _field = (enabled, tmpl) =>
  Schema.object({
    enabled: Schema.boolean().default(enabled),
    template: Schema.string().default(tmpl)
  }).default({ enabled, template: tmpl })

const _trigger = (enabled) => Schema.boolean().default(enabled)

const Config = Schema.object({
  enabled: Schema.boolean().default(false),
  triggers: Schema.object({
    turnComplete:   _trigger(true),
    approvalRequest: _trigger(false),
    userQuestion:   _trigger(false),
    agentError:     _trigger(false),
    agentRunning:   _trigger(false)
  }).default({
    turnComplete: true,
    approvalRequest: false,
    userQuestion: false,
    agentError: false,
    agentRunning: false
  }),
  method: Schema.union(["GET", "POST"]).default("POST"),
  contentType: Schema.union(["json", "form"]).default("json"),
  bodyMode: Schema.union(["fields", "text"]).default("fields"),
  customText: Schema.string().default(""),
  url: Schema.string().default(""),
  headers: Schema.array(
    Schema.object({
      key: Schema.string().default(""),
      value: Schema.string().default("")
    })
  ).default([]),
  fields: Schema.object({
    sessionId:       _field(true,  "{{sessionId}}"),
    sessionName:     _field(false, "{{sessionName}}"),
    turn:            _field(true,  "{{turn}}"),
    time:            _field(true,  "{{time}}"),
    trigger:         _field(false, "{{trigger}}"),
    toolName:        _field(false, "{{toolName}}"),
    reason:          _field(false, "{{reason}}"),
    error:           _field(false, "{{error}}"),
    question:        _field(false, "{{question}}"),
    status:          _field(false, "{{status}}"),
    userMessage:     _field(false, "{{userMessage}}"),
    assistantMessage: _field(false, "{{assistantMessage}}"),
    createdAt:       _field(false, "{{createdAt}}")
  }).default({
    sessionId:        { enabled: true,  template: "{{sessionId}}" },
    sessionName:      { enabled: false, template: "{{sessionName}}" },
    turn:             { enabled: true,  template: "{{turn}}" },
    time:             { enabled: true,  template: "{{time}}" },
    trigger:          { enabled: false, template: "{{trigger}}" },
    toolName:         { enabled: false, template: "{{toolName}}" },
    reason:           { enabled: false, template: "{{reason}}" },
    error:            { enabled: false, template: "{{error}}" },
    question:         { enabled: false, template: "{{question}}" },
    status:           { enabled: false, template: "{{status}}" },
    userMessage:      { enabled: false, template: "{{userMessage}}" },
    assistantMessage: { enabled: false, template: "{{assistantMessage}}" },
    createdAt:        { enabled: false, template: "{{createdAt}}" }
  })
})

// ── apply ───────────────────────────────────────────────────────
export function apply(ctx) {
  ctx.inject(["settings"], (sctx) => {
    let scope
    try {
      scope = sctx.settings.register(NS, Config)
    } catch (e) {
      console.error("[dsh-webhook-notifier] settings register failed", e)
      return
    }

    const want = (cfg, key) => cfg?.enabled && cfg.triggers?.[key]

    // ── Trigger: turn complete ──────────────────────────────────
    ctx.on("agent/turn-stopping", async (payload) => {
      try {
        const cfg = scope.get()
        if (!want(cfg, "turnComplete")) return
        const { agent, turn } = payload
        const session = getSession(ctx, agent)
        if (!session) return
        const data = collectTurnData(ctx, session, turn)
        data.trigger = "turnComplete"
        await notify(ctx, cfg, data, { sessionId: String(agent.id), turn })
      } catch (e) {
        console.error("[dsh-webhook-notifier] turn hook error", e)
      }
    })

    // ── Trigger: approval request (waterfall) ───────────────────
    // 注意：必须 prepend 在 dsh-acp 之前，否则 waterfall 被上游消费后收不到
    ctx.on("approval/request", (req, next) => {
      try {
        const cfg = scope.get()
        if (want(cfg, "approvalRequest")) {
          const data = baseData(req.agent?.id, "approvalRequest")
          fillSessionInfo(ctx, data, req.agent)
          data.toolName = req.toolName ?? ""
          data.reason = req.reason ?? ""
          notify(ctx, cfg, data, { sessionId: data.sessionId }).catch((e) => { console.error("[dsh-webhook-notifier] waterfall notify error", e) })
        }
      } catch (e) { console.error("[dsh-webhook-notifier] approval handler error", e) }
      return next()
    }, { prepend: true })

    // ── Trigger: user question (waterfall) ──────────────────────
    // 同样需要 prepend，避免被上游消费
    ctx.on("user-questions/request", (request, next) => {
      try {
        const cfg = scope.get()
        if (want(cfg, "userQuestion")) {
          const q = request.questions?.[0]
          const data = baseData(request.agent?.id, "userQuestion")
          fillSessionInfo(ctx, data, request.agent)
          data.question = q?.question ?? ""
          notify(ctx, cfg, data, { sessionId: data.sessionId }).catch((e) => { console.error("[dsh-webhook-notifier] waterfall notify error", e) })
        }
      } catch (e) {}
      return next()
    }, { prepend: true })

    // ── Trigger: agent error ────────────────────────────────────
    ctx.on("agent/error", async (payload) => {
      try {
        const cfg = scope.get()
        if (!want(cfg, "agentError")) return
        const { agent, turn } = payload
        const session = getSession(ctx, agent)
        const data = session ? collectTurnData(ctx, session, turn) : baseData(agent?.id, "agentError")
        if (!session) fillSessionInfo(ctx, data, agent)
        data.trigger = "agentError"
        data.error = String(payload.error?.message ?? payload.error ?? "")
        await notify(ctx, cfg, data, { sessionId: data.sessionId, turn })
      } catch (e) {}
    })

    // ── Trigger: agent running ──────────────────────────────────
    ctx.on("agent/status", async (payload) => {
      try {
        const cfg = scope.get()
        if (!want(cfg, "agentRunning")) return
        if (payload.status !== "running") return
        const { agent } = payload
        const session = getSession(ctx, agent)
        const data = session ? collectTurnData(ctx, session, 0) : baseData(agent?.id, "agentRunning")
        if (!session) fillSessionInfo(ctx, data, agent)
        data.trigger = "agentRunning"
        data.status = "running"
        data.turn = ""
        await notify(ctx, cfg, data, { sessionId: data.sessionId })
      } catch (e) {}
    })
  })

  // ── Web API for logs / test ───────────────────────────────────
  const ws = ctx.get("webServer")
  if (ws) {
    ws.register({
      kind: "prefix",
      path: "/dsh-webhook-notifier",
      handler: (req, res) => {
        const url = new URL(req.url, "http://localhost")
        const path = url.pathname.replace(/\/+$/, "")

        if (path === "/dsh-webhook-notifier/logs" && req.method === "GET") {
          res.setHeader("Content-Type", "application/json")
          res.setHeader("Access-Control-Allow-Origin", "*")
          res.end(JSON.stringify(logs.slice(0, LOG_CAP)))
          return
        }

        if (path === "/dsh-webhook-notifier/test" && req.method === "POST") {
          let body = ""
          req.on("data", (chunk) => { body += chunk })
          req.on("end", async () => {
            try {
              const testConfig = JSON.parse(body || "{}")
              const sample = {
                sessionId: "session-test-001",
                sessionName: "测试会话",
                turn: "1",
                time: fmtUtc8(new Date()),
                trigger: "turnComplete",
                type: "turnComplete",
                type_cn: "回合完成",
                toolName: "bash",
                reason: "测试通知",
                error: "",
                question: "你确定要执行吗？",
                status: "running",
                userMessage: "这是一条测试消息",
                assistantMessage: "这是一条测试回复",
                createdAt: fmtUtc8(new Date())
              }
              const result = await sendHttp(testConfig, sample)
              logs.unshift({
                id: logId(),
                time: fmtUtc8(new Date()),
                sessionId: "session-test-001",
                turn: 1,
                trigger: "test",
                type_cn: "测试",
                method: testConfig.method,
                url: result.url,
                ok: result.ok,
                statusCode: result.statusCode,
                response: result.response,
                error: result.error,
                test: true,
                sentType: result.type ?? "test",
                sentTypeCn: result.typeCn ?? "测试",
                sentBody: result.sentBody ?? "",
                sentContentType: result.sentContentType ?? "",
                sentHeaders: result.sentHeaders ?? {}
              })
              if (logs.length > LOG_CAP) logs.length = LOG_CAP
              res.setHeader("Content-Type", "application/json")
              res.setHeader("Access-Control-Allow-Origin", "*")
              res.end(JSON.stringify(result))
            } catch (e) {
              res.setHeader("Content-Type", "application/json")
              res.end(JSON.stringify({ ok: false, error: String(e) }))
            }
          })
          return
        }

        res.statusCode = 404
        res.end("Not found")
      }
    })
  }
}

// type 中文映射
const TYPE_CN = {
  turnComplete: "回合完成",
  approvalRequest: "权限申请",
  userQuestion: "AI 提问",
  agentError: "AI 出错",
  agentRunning: "AI 开始运行",
  test: "测试"
}

// ── core notify ─────────────────────────────────────────────────
function logId() {
  return Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6)
}

async function notify(ctx, cfg, data, meta) {
  const typeVal = data.trigger || data.type || ""
  data.type = typeVal
  data.type_cn = TYPE_CN[typeVal] || typeVal
  let result
  try {
    result = await sendHttp(cfg, data)
  } catch (e) {
    result = { ok: false, url: cfg.url, method: cfg.method, error: String(e && e.message || e), type: typeVal, typeCn: data.type_cn, sentBody: "", sentContentType: "", sentHeaders: {} }
  }
  logs.unshift({
    id: logId(),
    time: fmtUtc8(new Date()),
    sessionId: meta?.sessionId ?? "",
    turn: meta?.turn ?? "",
    trigger: data.trigger ?? "",
    type_cn: data.type_cn,
    method: cfg.method,
    url: result.url,
    ok: result.ok,
    statusCode: result.statusCode,
    response: result.response,
    error: result.error,
    // 实际发送内容
    sentType: result.type ?? typeVal,
    sentTypeCn: data.type_cn,
    sentBody: result.sentBody ?? "",
    sentContentType: result.sentContentType ?? "",
    sentHeaders: result.sentHeaders ?? {}
  })
  if (logs.length > LOG_CAP) logs.length = LOG_CAP
}

// ── helpers ─────────────────────────────────────────────────────
function fmtUtc8(date) {
  const d = new Date(date.getTime() + 8 * 3600000)
  const pad = (n) => (n < 10 ? "0" + n : "" + n)
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) +
    " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds())
}

function baseData(sessionId, trigger) {
  return {
    sessionId: String(sessionId ?? ""),
    sessionName: "",
    turn: "",
    time: fmtUtc8(new Date()),
    trigger,
    type: trigger ?? "",
    type_cn: TYPE_CN[trigger ?? ""] || (trigger ?? ""),
    toolName: "",
    reason: "",
    error: "",
    question: "",
    status: "",
    userMessage: "",
    assistantMessage: "",
    createdAt: ""
  }
}

function getSession(ctx, agent) {
  const sessions = ctx.get("sessions")
  if (!sessions || !agent?.id) return undefined
  try { return sessions.get(agent.id) } catch (e) { return undefined }
}

// 从 agent 填充 sessionName（标题）/ 会话ID，供 approval / user-question 等事件使用
function fillSessionInfo(ctx, data, agent) {
  const session = getSession(ctx, agent)
  if (!session) {
    // session 未找到时，无法取标题，保持 sessionId 作名称
    data.sessionName = data.sessionId
    return
  }
  data.sessionId = String(session.id)
  data.sessionName = resolveSessionName(ctx, session)
  if (session.header?.createdAt) data.createdAt = fmtUtc8(new Date(session.header.createdAt))
}

// 解析会话可读名称：子代理向上取父会话标题，否则取 sessionTitle
function resolveSessionName(ctx, session) {
  // 子代理 session 无标题，向上找父会话
  if (session.header?.origin === 'subagent' && session.header?.parentSession) {
    const sessions = ctx.get("sessions")
    if (sessions) {
      try {
        const parent = sessions.get(session.header.parentSession)
        if (parent) {
          const ts = ctx.get("sessionTitle")
          if (ts) {
            const s = ts.get(parent)
            if (s && s.title) return s.title
          }
          return String(parent.id)
        }
      } catch (e) {}
    }
  }
  const ts = ctx.get("sessionTitle")
  if (ts) {
    try {
      const s = ts.get(session)
      if (s && s.title) return s.title
    } catch (e) {}
  }
  return String(session.id)
}

function collectTurnData(ctx, session, turn) {
  const sn = resolveSessionName(ctx, session)
  const msgs = typeof session.deriveMessages === "function" ? session.deriveMessages() : []
  let uMsg = "", aMsg = ""
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]
    if (!m) continue
    // 只取真实来源：AI 回复 source.kind === 'model'，用户消息 source.kind === 'user'
    if (m.role === "assistant" && !aMsg && m.source?.kind === "model") aMsg = extractText(m.content)
    if (m.role === "user" && !uMsg && m.source?.kind === "user") uMsg = extractText(m.content)
    if (uMsg && aMsg) break
  }
  const ca = session.header?.createdAt ? fmtUtc8(new Date(session.header.createdAt)) : ""
  const data = baseData(session.id, "")
  data.sessionName = sn
  data.turn = String(turn)
  data.userMessage = uMsg
  data.assistantMessage = aMsg
  data.createdAt = ca
  return data
}

function extractText(blocks) {
  if (!Array.isArray(blocks)) return ""
  const parts = []
  for (const b of blocks) {
    if (b?.type !== "text" || typeof b.text !== "string") continue
    // 跳过 DSH 注入的 system-reminder / skill 提示块（如 <system-reminder>、<available_skills>）
    if (/^\s*<system-reminder>/.test(b.text)) continue
    if (/^\s*<available_skills>/.test(b.text)) continue
    // 跳过注入的运行时上下文快照（"Current runtime context..."）
    if (/^\s*Current runtime context\./.test(b.text)) continue
    if (/^\s*This snapshot supersedes earlier runtime-context/.test(b.text)) continue
    parts.push(b.text)
  }
  return parts.join(" ").trim()
}

function replaceVars(tmpl, data) {
  return String(tmpl).replace(/\{\{(\w+)\}\}/g, (m, name) => data[name] !== undefined ? String(data[name]) : m)
}

async function sendHttp(cfg, data) {
  if (!cfg.url) return { ok: false, error: "URL 未配置" }
  let url = cfg.url
  const fields = cfg.fields || {}
  const keys = Object.keys(fields)

  // 收集已启用的字段（type 总是发送，值为当前推送类型）
  const enabledFields = []
  for (const k of keys) {
    const f = fields[k]
    if (f?.enabled && f.template) enabledFields.push({ k, f })
  }

  // 构建 KV 列表
  const kvs = []
  const typeVal = data.trigger || data.type || ""
  const typeCn = data.type_cn || TYPE_CN[typeVal] || typeVal
  // 替换占位符后，将字面量 \n 转为真实换行（JSON.stringify 会再转义为 \n，接收方解析后得到换行）
  const rv = (tmpl) => replaceVars(tmpl, data).replace(/\\n/g, "\n")
  if (cfg.bodyMode === "text") {
    // 自定义文本模式：发送参数 msg（支持占位符），外加固定 type + type_cn
    kvs.push({ k: "msg", v: rv(cfg.customText || "") })
    kvs.push({ k: "type", v: typeVal })
    kvs.push({ k: "type_cn", v: typeCn })
  } else {
    // 预设字段模式
    for (const { k, f } of enabledFields) {
      kvs.push({ k, v: rv(f.template) })
    }
    kvs.push({ k: "type", v: typeVal })
    kvs.push({ k: "type_cn", v: typeCn })
  }

  let body = undefined
  const headers = {}
  for (const h of (cfg.headers || [])) {
    if (h?.key) headers[h.key] = h.value ?? ""
  }

  if (cfg.method === "GET") {
    const params = kvs.map(({ k, v }) => encodeURIComponent(k) + "=" + encodeURIComponent(v))
    if (params.length > 0) url += (url.includes("?") ? "&" : "?") + params.join("&")
  } else {
    if (cfg.contentType === "form") {
      body = kvs.map(({ k, v }) => encodeURIComponent(k) + "=" + encodeURIComponent(v)).join("&")
      headers["Content-Type"] = "application/x-www-form-urlencoded"
    } else {
      const obj = {}
      for (const { k, v } of kvs) obj[k] = v
      body = JSON.stringify(obj)
      headers["Content-Type"] = "application/json"
    }
  }

  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    const res = await fetch(url, {
      method: cfg.method,
      headers,
      body: cfg.method === "GET" ? undefined : body,
      signal: controller.signal
    })
    clearTimeout(timeout)
    const text = await res.text()
    return {
      ok: res.ok,
      url,
      method: cfg.method,
      statusCode: res.status,
      response: text.slice(0, 1000),
      error: res.ok ? undefined : (text.slice(0, 500) || String(res.status)),
      // 实际发送内容（供日志展示）
      type: typeVal,
      typeCn: typeCn,
      sentBody: body || "",
      sentContentType: headers["Content-Type"] || "",
      sentHeaders: headers
    }
  } catch (e) {
    return { ok: false, url, method: cfg.method, error: String(e), type: typeVal, typeCn: typeCn, sentBody: body || "", sentContentType: headers["Content-Type"] || "", sentHeaders: headers }
  }
}