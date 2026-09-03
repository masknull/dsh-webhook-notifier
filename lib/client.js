// dsh-webhook-notifier — browser half
// Settings page under "设置 → Webhook 通知"
// Uses settingsScope for config, fetch for logs/test

window.__ModuleLoader__.load({
  id: "dsh-webhook-notifier",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require("react")
    var prim = null
    try { prim = require("@deepseek-ai/dsh-client-ui-primitives") } catch (e) {}

    var NS = "webhook-notifier"
    var API_BASE = "/dsh-webhook-notifier"

// ── CSS（对齐 DSH 设置-插件-插件配置 PluginCard 样式）────
    var CSS = ""
      + ".dsh-wh-panel{padding:0;display:flex;flex-direction:column;gap:20px}"
      + ".dsh-wh-card{border:.5px solid var(--dsw-alias-border-l4,#30363d);background:var(--dsw-alias-bg-layer-3,#0d1117);border-radius:16px;padding:0;transition:border-color .16s,background .16s}"
      + ".dsh-wh-card:hover{border-color:var(--dsw-alias-label-dimmed,#8b949e)}"
      + ".dsh-wh-card-open{background:var(--dsw-alias-bg-layer-2,#161b22);border-color:var(--dsw-alias-label-dimmed,#8b949e)}"
      + ".dsh-wh-card-static{display:flex;align-items:center;justify-content:space-between;padding:16px 20px}"
      + ".dsh-wh-card-head{appearance:none;display:flex;align-items:center;gap:12px;width:100%;box-sizing:border-box;font:inherit;color:inherit;text-align:left;cursor:pointer;background:0 0;border:0;border-radius:12px;padding:16px 20px}"
      + ".dsh-wh-card-head:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c8bf5);outline-offset:-2px}"
      + ".dsh-wh-card-head h3{margin:0;flex:1;color:var(--dsw-alias-label-primary,#e6edf3);font-size:15px;font-weight:600;line-height:1.4}"
      + ".dsh-wh-chevron{color:var(--dsw-alias-label-tertiary,#8b949e);flex:none;display:inline-flex;transition:transform .16s}"
      + ".dsh-wh-chevron-open{transform:rotate(180deg)}"
      + ".dsh-wh-card-body{border-top:.5px solid var(--dsw-alias-border-l2,#30363d);margin:0 20px;padding:16px 0 12px}"
      + ".dsh-wh-row{display:flex;align-items:center;gap:12px}"
      + ".dsh-wh-row+.dsh-wh-row{margin-top:12px}"
      + ".dsh-wh-label{font-size:12px;color:var(--dsw-alias-label-secondary,#8b949e);min-width:56px;white-space:nowrap;line-height:1.5}"
      + ".dsh-wh-input{flex:1;box-sizing:border-box;height:34px;background:var(--dsw-alias-bg-layer-3,#0d1117);color:var(--dsw-alias-label-primary,#e6edf3);border:.5px solid var(--dsw-alias-border-l4,#30363d);border-radius:8px;padding:0 12px;font:inherit;font-size:13px;line-height:1.5}"
      + ".dsh-wh-input:focus{outline:2px solid var(--dsw-alias-brand-primary,#4c8bf5);outline-offset:-1px;border-color:transparent}"
      + ".dsh-wh-input::placeholder{color:var(--dsw-alias-label-dimmed,#8b949e)}"
      + ".dsh-wh-select{height:36px;background:var(--dsw-alias-bg-module-platform,#21262d);color:var(--dsw-alias-label-primary,#e6edf3);border:none;border-radius:18px;padding:0 14px;font:inherit;font-size:14px;line-height:22px;cursor:pointer;appearance:auto;-webkit-appearance:auto}"
      + ".dsh-wh-select:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}"
      + ".dsh-wh-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c8bf5);outline-offset:-2px}"
      + ".dsh-wh-textarea{flex:1;box-sizing:border-box;min-height:80px;resize:vertical;background:var(--dsw-alias-bg-layer-3,#0d1117);color:var(--dsw-alias-label-primary,#e6edf3);border:.5px solid var(--dsw-alias-border-l4,#30363d);border-radius:8px;padding:6px 12px;font:inherit;font-size:13px;line-height:1.5}"
      + ".dsh-wh-textarea:focus{outline:2px solid var(--dsw-alias-brand-primary,#4c8bf5);outline-offset:-1px;border-color:transparent}"
      + ".dsh-wh-checkbox{accent-color:var(--dsw-alias-brand-primary,#4c8bf5);width:16px;height:16px}"
      + ".dsh-wh-btn{background:var(--dsw-alias-bg-layer-3,#0d1117);color:var(--dsw-alias-label-primary,#e6edf3);border:.5px solid var(--dsw-alias-border-l2,#30363d);border-radius:8px;height:34px;padding:0 14px;font-size:13px;line-height:1.5;cursor:pointer;font-family:inherit}"
      + ".dsh-wh-btn:hover{border-color:var(--dsw-alias-label-dimmed,#8b949e)}"
      + ".dsh-wh-btn-primary{background:var(--dsw-alias-label-primary,#e6edf3);color:var(--dsw-alias-bg-layer-3,#0d1117);border:none}"
      + ".dsh-wh-btn-danger{color:var(--dsw-alias-state-error-primary,#f85149);border-color:var(--dsw-alias-state-error-primary,#f85149)}"
      + ".dsh-wh-pre{background:var(--dsw-alias-bg-layer-3,#0d1117);border:.5px solid var(--dsw-alias-border-l1,#21262d);border-radius:8px;padding:10px;font-size:12px;white-space:pre-wrap;word-break:break-all;color:var(--dsw-alias-label-primary,#e6edf3);font-family:monospace;line-height:1.5}"
      + ".dsh-wh-field-row{display:flex;align-items:center;gap:12px;padding:8px 0}"
      + ".dsh-wh-field-row+.dsh-wh-field-row{border-top:.5px solid var(--dsw-alias-border-l2,#30363d)}"
      + ".dsh-wh-field-label{font-size:13px;color:var(--dsw-alias-label-primary,#e6edf3);font-weight:500;min-width:80px}"
      + ".dsh-wh-hint{font-size:12px;color:var(--dsw-alias-label-tertiary,#8b949e);margin:0;line-height:1.5}"
      + ".dsh-wh-title{font-size:15px;color:var(--dsw-alias-label-primary,#e6edf3);font-weight:600}"
      + ".dsh-wh-tabs{display:flex;border-bottom:1px solid var(--dsw-alias-border-l1,#21262d);margin-bottom:14px}"
      + ".dsh-wh-tab{padding:8px 16px;font-size:13px;color:var(--dsw-alias-label-secondary,#8b949e);cursor:pointer;border-bottom:2px solid transparent}"
      + ".dsh-wh-tab:hover{color:var(--dsw-alias-label-primary,#e6edf3)}"
      + ".dsh-wh-tab-active{color:var(--dsw-alias-brand-primary,#4c8bf5);border-bottom-color:var(--dsw-alias-brand-primary,#4c8bf5);font-weight:600}"
      + ".dsh-wh-result-card{border:.5px solid var(--dsw-alias-border-l1,#21262d);border-radius:8px;padding:10px;font-size:12px;white-space:pre-wrap;word-break:break-all;color:var(--dsw-alias-label-primary,#e6edf3);font-family:monospace;line-height:1.5}"
      + ".dsh-wh-log-item{border:.5px solid var(--dsw-alias-border-l1,#21262d);border-radius:8px;overflow:hidden}"
      + ".dsh-wh-log-item+.dsh-wh-log-item{margin-top:4px}"
      + ".dsh-wh-log-row{display:flex;align-items:center;gap:8px;padding:8px 12px;font-size:12px;color:var(--dsw-alias-label-secondary,#8b949e);background:var(--dsw-alias-bg-layer-3,#0d1117)}"
      + ".dsh-wh-log-row:hover{background:var(--dsw-alias-bg-layer-2,#161b22)}"
      + ".dsh-wh-log-chev{flex:none;width:14px;color:var(--dsw-alias-label-tertiary,#8b949e);display:inline-flex;justify-content:center;transition:transform .16s;font-size:10px}"
      + ".dsh-wh-log-chev.open{transform:rotate(90deg)}"
      + ".dsh-wh-log-detail{border-top:.5px solid var(--dsw-alias-border-l1,#21262d);padding:8px 12px 10px 34px;background:var(--dsw-alias-bg-layer-2,#161b22);font-size:12px}"
      + ".dsh-wh-ok{color:var(--dsw-alias-state-success-primary,#3fb950)}"
      + ".dsh-wh-err{color:var(--dsw-alias-state-error-primary,#f85149)}"
      + ".dsh-wh-overlay{position:fixed;inset:0;z-index:2000;display:flex;align-items:center;justify-content:center;background:var(--dsw-alias-bg-mask-1,rgba(0,0,0,.5))}"
      + ".dsh-wh-modal{background:var(--dsw-alias-bg-layer-2,#161b22);border:1px solid var(--dsw-alias-border-l1,#21262d);border-radius:16px;width:min(560px,calc(100vw - 48px));max-height:min(560px,80vh);display:flex;flex-direction:column;box-shadow:var(--dsw-elevation-prominent,0 8px 24px rgba(0,0,0,.4))}"
      + ".dsh-wh-modal-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1,#21262d)}"
      + ".dsh-wh-modal-head h3{margin:0;font-size:15px;color:var(--dsw-alias-label-primary,#e6edf3);font-weight:600}"
      + ".dsh-wh-modal-close{cursor:pointer;width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#8b949e);font-size:16px;border-radius:6px}"
      + ".dsh-wh-modal-close:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.05))}"
      + ".dsh-wh-modal-body{padding:14px 16px;overflow-y:auto}"
      + ".dsh-wh-var-item{display:flex;align-items:center;gap:8px;padding:7px 0;cursor:pointer;border-radius:6px}"
      + ".dsh-wh-var-item:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.05))}"
      + ".dsh-wh-var-item+.dsh-wh-var-item{border-top:.5px solid var(--dsw-alias-border-l2,#30363d)}"
      + ".dsh-wh-var-name{color:var(--dsw-alias-brand-primary,#4c8bf5);font-weight:700;font-size:12px;font-family:monospace;min-width:110px}"
      + ".dsh-wh-var-desc{color:var(--dsw-alias-label-secondary,#8b949e);font-size:12px;flex:1}"
      + ".dsh-wh-copy-hint{color:var(--dsw-alias-state-success-primary,#3fb950);font-size:11px;min-width:40px;text-align:right}"
      + ".dsh-wh-ok{color:var(--dsw-alias-state-success-primary)}"
      + ".dsh-wh-err{color:var(--dsw-alias-state-error-primary)}"

    // ── data ────────────────────────────────────────────────────
    var SAMPLE = {
      sessionId: "session-demo-001",
      sessionName: "示例会话",
      turn: "3",
      time: "2025-01-15 14:30:00",
      trigger: "turnComplete",
      toolName: "bash",
      reason: "需要执行命令",
      error: "模型请求超时",
      question: "你确定要执行吗？",
      status: "running",
      stopReason: "completed",
      workflowName: "test-workflow",
      subagentLabel: "research-agent",
      userMessage: "帮我总结一下目前的情况",
      assistantMessage: "好的，以下是总结...",
      createdAt: "2025-01-15 10:00:00"
    }

    var FIELD_META = [
      { key: "sessionId", label: "会话 ID", defTmpl: "{{sessionId}}" },
      { key: "sessionName", label: "会话名称", defTmpl: "{{sessionName}}" },
      { key: "turn", label: "回合数", defTmpl: "{{turn}}" },
      { key: "time", label: "时间 (UTC+8)", defTmpl: "{{time}}" },
      { key: "trigger", label: "触发场景", defTmpl: "{{trigger}}" },
      { key: "toolName", label: "工具名", defTmpl: "{{toolName}}" },
      { key: "reason", label: "原因", defTmpl: "{{reason}}" },
      { key: "error", label: "错误信息", defTmpl: "{{error}}" },
      { key: "question", label: "提问内容", defTmpl: "{{question}}" },
      { key: "status", label: "状态", defTmpl: "{{status}}" },
      { key: "stopReason", label: "停止原因", defTmpl: "{{stopReason}}" },
      { key: "workflowName", label: "Workflow 名称", defTmpl: "{{workflowName}}" },
      { key: "subagentLabel", label: "子代理标签", defTmpl: "{{subagentLabel}}" },
      { key: "userMessage", label: "用户消息", defTmpl: "{{userMessage}}" },
      { key: "assistantMessage", label: "AI 回复", defTmpl: "{{assistantMessage}}" },
      { key: "createdAt", label: "创建时间", defTmpl: "{{createdAt}}" }
    ]

    var AVAILABLE_VARS = [
      { name: "{{type}}", desc: "推送消息类型（固定发送，如 turnComplete/approvalRequest）" },
      { name: "{{type_cn}}", desc: "推送消息类型中文（固定发送，如 回合完成/权限申请）" },
      { name: "{{sessionId}}", desc: "会话 ID" },
      { name: "{{sessionName}}", desc: "会话名称" },
      { name: "{{turn}}", desc: "回合编号" },
      { name: "{{time}}", desc: "当前时间 (UTC+8)" },
      { name: "{{trigger}}", desc: "触发场景（同 type）" },
      { name: "{{toolName}}", desc: "触发工具名（权限申请时）" },
      { name: "{{reason}}", desc: "原因（权限申请时）" },
      { name: "{{error}}", desc: "错误信息（出错时）" },
      { name: "{{question}}", desc: "提问内容（AI 提问时）" },
      { name: "{{status}}", desc: "状态（开始运行时）" },
      { name: "{{stopReason}}", desc: "停止原因（子代理/Workflow 完成时）" },
      { name: "{{workflowName}}", desc: "Workflow 名称" },
      { name: "{{subagentLabel}}", desc: "子代理标签" },
      { name: "{{userMessage}}", desc: "用户最后一条消息" },
      { name: "{{assistantMessage}}", desc: "AI 最后一条回复" },
      { name: "{{createdAt}}", desc: "会话创建时间" }
    ]

    var TRIGGER_META = [
      { key: "turnComplete", label: "AI 回合完成时" },
      { key: "approvalRequest", label: "权限申请时 (approval)" },
      { key: "userQuestion", label: "AI 提问时" },
      { key: "agentError", label: "AI 出错时" },
      { key: "agentRunning", label: "AI 开始运行时" },
      { key: "subagentEnd", label: "子代理完成时" },
      { key: "workflowEnd", label: "Workflow 完成时" }
    ]

    function replaceVars(tmpl, data) {
      return String(tmpl).replace(/\{\{(\w+)\}\}/g, function (m, name) { return data[name] !== undefined ? String(data[name]) : m })
    }

    function buildPreview(cfg) {
      var params = []
      if (cfg.bodyMode === "text") {
        params.push("msg=" + replaceVars(cfg.customText || "", SAMPLE))
        params.push("type=" + SAMPLE.trigger)
      } else {
        var fields = cfg.fields || {}
        var keys = Object.keys(fields)
        var enabled = keys.filter(function (k) { return fields[k]?.enabled })
        enabled.forEach(function (k) { params.push(k + "=" + replaceVars(fields[k].template, SAMPLE)) })
        params.push("type=" + SAMPLE.trigger)
      }
      if (cfg.method === "GET") {
        var url = cfg.url || ""
        if (params.length > 0) url += (url.indexOf("?") >= 0 ? "&" : "?") + params.join("&")
        return { method: "GET", url: url, body: "", contentType: "" }
      }
      if (cfg.contentType === "form") {
        return { method: "POST", url: cfg.url, body: params.join("&"), contentType: "application/x-www-form-urlencoded" }
      }
      var obj = {}
      for (var i = 0; i < params.length; i++) {
        var p = params[i].split("=")
        obj[p[0]] = decodeURIComponent(p[1] || "")
      }
      return { method: "POST", url: cfg.url, body: JSON.stringify(obj), contentType: "application/json" }
    }

    // ── Collapsible card ────────────────────────────────────────
    function CollapsibleCard(props) {
      var title = props.title
      var collapsed = !!props.collapsed
      var onToggle = props.onToggle
      var Chevron = (prim && prim.IconChevronDownOutline14) ? prim.IconChevronDownOutline14 : null
      var cardClass = "dsh-wh-card" + (collapsed ? "" : " dsh-wh-card-open")
      var chevClass = "dsh-wh-chevron" + (collapsed ? "" : " dsh-wh-chevron-open")
      var chevronEl = Chevron ? React.createElement(Chevron, { size: 14, className: chevClass })
        : React.createElement("span", { className: chevClass }, collapsed ? "▶" : "▼")
      return React.createElement("div", { className: cardClass },
        React.createElement("div", { className: "dsh-wh-card-head", onClick: onToggle },
          React.createElement("h3", null, title),
          chevronEl
        ),
        collapsed ? null : React.createElement("div", { className: "dsh-wh-card-body" }, props.children)
      )
    }

    // ── React component ─────────────────────────────────────────
    function WebhookSettingsPage(props) {
      var scope = props.scope

      // 从 settingsScope 读取配置
      var snap = scope.getSnapshot()
      var initialCfg = (snap && snap.value) || {}

      var configState = React.useState(initialCfg)
      var config = configState[0]
      var setConfig = configState[1]

      var logsState = React.useState([])
      var logs = logsState[0]
      var setLogs = logsState[1]

      var savedState = React.useState(false)
      var saved = savedState[0]
      var setSaved = savedState[1]

      var testState = React.useState(null)
      var testResult = testState[0]
      var setTestResult = testState[1]

      var tabState = React.useState("config")
      var activeTab = tabState[0]
      var setActiveTab = tabState[1]

      // 默认：除请求配置外，其他卡片全部收缩
      var collapsedState = React.useState({ triggers: true, request: false, fields: true, text: true, preview: true })
      var collapsed = collapsedState[0]
      var setCollapsed = collapsedState[1]

      var toggleCollapse = function (key) {
        setCollapsed(Object.assign({}, collapsed, { [key]: !collapsed[key] }))
      }

      var fieldsModalState = React.useState(false)
      var showFieldsModal = fieldsModalState[0]
      var setShowFieldsModal = fieldsModalState[1]

      // 日志行展开状态：默认全部收缩
      var expandedLogState = React.useState({})
      var expandedLog = expandedLogState[0]
      var setExpandedLog = expandedLogState[1]

      var toggleLog = function (id) {
        setExpandedLog(Object.assign({}, expandedLog, { [id]: !expandedLog[id] }))
      }

      // 加载日志
      React.useEffect(function () {
        fetch(API_BASE + "/logs").then(function (r) { return r.json() }).then(function (l) { setLogs(l) }).catch(function () {})
      }, [])

      // 订阅 settings 变化
      React.useEffect(function () {
        return scope.subscribe(function () {
          var s = scope.getSnapshot()
          if (s && s.value) setConfig(s.value)
        })
      }, [])

      var update = function (patch) { setConfig(Object.assign({}, config, patch)) }

      var updateField = function (key, patch) {
        var fields = Object.assign({}, config.fields, { [key]: Object.assign({}, config.fields[key], patch) })
        setConfig(Object.assign({}, config, { fields: fields }))
      }

      var updateHeader = function (idx, patch) {
        var headers = (config.headers || []).slice()
        headers[idx] = Object.assign({}, headers[idx], patch)
        setConfig(Object.assign({}, config, { headers: headers }))
      }

      var addHeader = function () {
        setConfig(Object.assign({}, config, { headers: (config.headers || []).concat([{ key: "", value: "" }]) }))
      }

      var removeHeader = function (idx) {
        setConfig(Object.assign({}, config, { headers: (config.headers || []).filter(function (_, i) { return i !== idx }) }))
      }

      var handleSave = async function () {
        for (var k of Object.keys(config)) {
          try { await scope.set(k, config[k]) } catch (e) {}
        }
        setSaved(true)
      }

      var handleTest = function () {
        fetch(API_BASE + "/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(config)
        }).then(function (r) { return r.json() }).then(function (r) {
          setTestResult(r)
          // 测试写入日志后刷新列表（独立处理，不覆盖测试结果）
          fetch(API_BASE + "/logs").then(function (rr) { return rr.json() }).then(function (l) { setLogs(l) }).catch(function () {})
        }).catch(function (e) { setTestResult({ ok: false, error: String(e) }) })
      }

      var handleClearLogs = function () { setLogs([]) }

      var preview = buildPreview(config)

      // ── 配置 tab ──────────────────────────────────────────────
      var configTab = React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "16px" } },
        // 启用（不折叠，固定显示）
        React.createElement("div", { className: "dsh-wh-card dsh-wh-card-static" },
          React.createElement("span", { className: "dsh-wh-title" }, "Webhook 通知"),
          React.createElement("input", {
            type: "checkbox", className: "dsh-wh-checkbox",
            checked: config.enabled,
            onChange: function () { update({ enabled: !config.enabled }) }
          })
        ),
        // 请求配置（默认展开）
        React.createElement(CollapsibleCard, { title: "请求配置", collapsed: collapsed.request, onToggle: function () { toggleCollapse("request") } },
          React.createElement("div", { className: "dsh-wh-row" },
            React.createElement("label", { className: "dsh-wh-label" }, "方法"),
            React.createElement("select", {
              className: "dsh-wh-select", value: config.method,
              onChange: function (e) { update({ method: e.target.value }) }
            },
              React.createElement("option", { value: "GET" }, "GET"),
              React.createElement("option", { value: "POST" }, "POST")
            ),
            config.method === "POST" ? React.createElement(React.Fragment, null,
              React.createElement("label", { className: "dsh-wh-label", style: { minWidth: "60px" } }, "Body"),
              React.createElement("select", {
                className: "dsh-wh-select", value: config.contentType,
                onChange: function (e) { update({ contentType: e.target.value }) }
              },
                React.createElement("option", { value: "json" }, "JSON"),
                React.createElement("option", { value: "form" }, "Form")
              )
            ) : null
          ),
          React.createElement("div", { className: "dsh-wh-row" },
            React.createElement("label", { className: "dsh-wh-label" }, "URL"),
            React.createElement("input", {
              className: "dsh-wh-input", value: config.url || "",
              placeholder: "https://hooks.example.com/webhook",
              onChange: function (e) { update({ url: e.target.value }) }
            })
          ),
          React.createElement("div", { className: "dsh-wh-row" },
            React.createElement("label", { className: "dsh-wh-label" }, "发送方式"),
            React.createElement("select", {
              className: "dsh-wh-select", value: config.bodyMode || "fields",
              onChange: function (e) { update({ bodyMode: e.target.value }) }
            },
              React.createElement("option", { value: "fields" }, "预设文本"),
              React.createElement("option", { value: "text" }, "自定义文本")
            )
          ),
          React.createElement("h3", { style: { fontSize: "13px", color: "var(--dsw-alias-label-secondary, #8b949e)", fontWeight: "500", margin: "10px 0 6px" } }, "自定义请求头"),
          (config.headers || []).map(function (h, i) {
            return React.createElement("div", { className: "dsh-wh-row", key: i },
              React.createElement("input", { className: "dsh-wh-input", style: { width: "150px" }, value: h.key || "", placeholder: "Key", onChange: function (e) { updateHeader(i, { key: e.target.value }) } }),
              React.createElement("input", { className: "dsh-wh-input", value: h.value || "", placeholder: "Value", onChange: function (e) { updateHeader(i, { value: e.target.value }) } }),
              React.createElement("button", { className: "dsh-wh-btn dsh-wh-btn-danger", onClick: function () { removeHeader(i) } }, "×")
            )
          }),
          React.createElement("button", { className: "dsh-wh-btn", onClick: addHeader, style: { marginTop: "6px" } }, "+ 添加 Header")
        ),
        // 触发场景
        React.createElement(CollapsibleCard, { title: "触发场景", collapsed: collapsed.triggers, onToggle: function () { toggleCollapse("triggers") } },
          TRIGGER_META.map(function (tm) {
            var tg = Object.assign({ turnComplete: true, approvalRequest: false, userQuestion: false, agentError: false, agentRunning: false, subagentEnd: false, workflowEnd: false }, config.triggers || {})
            return React.createElement("div", { className: "dsh-wh-row", key: tm.key },
              React.createElement("input", {
                type: "checkbox", className: "dsh-wh-checkbox",
                checked: !!tg[tm.key],
                onChange: function () {
                  var next = Object.assign({}, tg, { [tm.key]: !tg[tm.key] })
                  update({ triggers: next })
                }
              }),
              React.createElement("label", { className: "dsh-wh-field-label", style: { minWidth: "auto" } }, tm.label)
            )
          })
        ),
        // 预设文本（原名：发送字段）
        React.createElement(CollapsibleCard, { title: "预设文本", collapsed: collapsed.fields, onToggle: function () { toggleCollapse("fields") } },
          FIELD_META.map(function (fm) {
            var f = (config.fields || {})[fm.key] || { enabled: false, template: fm.defTmpl }
            return React.createElement("div", { className: "dsh-wh-field-row", key: fm.key },
              React.createElement("input", { type: "checkbox", className: "dsh-wh-checkbox", checked: f.enabled, onChange: function () { updateField(fm.key, { enabled: !f.enabled }) } }),
              React.createElement("label", { className: "dsh-wh-field-label" }, fm.label),
              React.createElement("input", { className: "dsh-wh-input", value: f.template || "", placeholder: fm.defTmpl, onChange: function (e) { updateField(fm.key, { template: e.target.value }) } })
            )
          })
        ),
        // 自定义文本（独立块，发送参数 msg）
        React.createElement(CollapsibleCard, { title: "自定义文本", collapsed: collapsed.text, onToggle: function () { toggleCollapse("text") } },
          React.createElement("p", { className: "dsh-wh-hint", style: { marginBottom: "8px" } }, "发送参数为 msg，内容支持使用占位符（如 {{sessionId}}、{{turn}}、{{type}}）。"),
          React.createElement("div", { className: "dsh-wh-row", style: { alignItems: "stretch" } },
            React.createElement("textarea", {
              className: "dsh-wh-textarea", value: config.customText || "",
              placeholder: "如：{{sessionId}} 的回合 {{turn}} 已完成，触发场景 {{type}}",
              onChange: function (e) { update({ customText: e.target.value }) }
            })
          ),
          React.createElement("p", { className: "dsh-wh-hint", style: { marginTop: "8px" } }, "需在「请求配置 → 发送方式」选择「自定义文本」才会发送此内容。")
        ),
        // 预览
        React.createElement(CollapsibleCard, { title: "预览", collapsed: collapsed.preview, onToggle: function () { toggleCollapse("preview") } },
          React.createElement("div", { className: "dsh-wh-pre" },
            preview.method + " " + preview.url + "\n" +
            (preview.contentType ? "Content-Type: " + preview.contentType + "\n" : "") +
            (preview.body ? "\n" + preview.body : "")
          )
        ),
        // 按钮
        React.createElement("div", { className: "dsh-wh-row", style: { gap: "12px" } },
          React.createElement("button", { className: "dsh-wh-btn dsh-wh-btn-primary", onClick: handleSave }, saved ? "✓ 已保存" : "💾 保存"),
          React.createElement("button", { className: "dsh-wh-btn", onClick: handleTest }, "🔍 测试发送"),
          React.createElement("button", { className: "dsh-wh-btn", onClick: function () { setShowFieldsModal(true) } }, "📋 字段详情")
        ),
        testResult ? React.createElement("div", { className: "dsh-wh-result-card" },
          "> **测试结果**  \n" +
          (testResult.ok ? "✅ 发送成功" : "❌ 发送失败") + "  \n" +
          "> 方法: `" + (testResult.method || "") + "`  \n" +
          "> URL: `" + (testResult.url || "") + "`  \n" +
          (testResult.statusCode != null ? "> 状态码: `" + testResult.statusCode + "`  \n" : "") +
          (testResult.ok && testResult.response ? "> 响应: `" + testResult.response + "`  \n" : "") +
          (testResult.error ? "> 错误: `" + testResult.error + "`  \n" : "")
        ) : null
      )

      // ── 日志 tab ──────────────────────────────────────────────
      var logRows = logs.slice(0, 50).map(function (log) {
        var logId = log.id || log.time || ""
        var sc = log.ok ? "dsh-wh-ok" : "dsh-wh-err"
        var st = log.ok ? (log.statusCode != null ? String(log.statusCode) : "OK") : "失败"
        // 前端中文映射，不依赖后端字段
        var typeCnMap = {
          turnComplete: "回合完成",
          approvalRequest: "权限申请",
          userQuestion: "AI 提问",
          agentError: "AI 出错",
          agentRunning: "AI 开始运行",
          subagentEnd: "子代理完成",
          workflowEnd: "Workflow 完成",
          test: "测试"
        }
        var typeKey = log.sentType || log.trigger || ""
        var typeCn = log.sentTypeCn || log.type_cn || typeCnMap[typeKey] || typeKey
        var isOpen = !!expandedLog[logId]
        var detailRows = []
        if (isOpen) {
          var details = [
            { k: "时间", v: String(log.time || "") },
            { k: "会话", v: String(log.sessionId || "") },
            { k: "触发场景", v: String(log.trigger || "") },
            { k: "发送 type", v: String(log.sentType || log.trigger || "") },
            { k: "发送 type_cn", v: typeCn }
          ]
          if (log.sentContentType) details.push({ k: "Content-Type", v: String(log.sentContentType) })
          // 始终显示请求内容：POST 显示 body，GET 显示 URL 中的参数
          var sentBodyVal = log.sentBody || ""
          if (!sentBodyVal && log.method === "GET") {
            var qIdx = String(log.url || "").indexOf("?")
            sentBodyVal = qIdx >= 0 ? String(log.url || "").slice(qIdx + 1) : "(GET 无参数)"
          }
          details.push({ k: "请求内容", v: sentBodyVal || "(无)" })
          details.push({ k: "状态", v: st })
          if (log.statusCode != null) details.push({ k: "状态码", v: String(log.statusCode) })
          if (log.response) details.push({ k: "响应", v: String(log.response) })
          if (log.error) details.push({ k: "错误", v: String(log.error) })
          detailRows = details.map(function (d) {
            var isErr = d.k === "错误"
            return React.createElement("div", { key: d.k, style: { display: "flex", gap: "8px", padding: "3px 0", lineHeight: "1.5" } },
              React.createElement("span", { style: { minWidth: "84px", flex: "none", color: "var(--dsw-alias-label-tertiary,#8b949e)" } }, d.k),
              React.createElement("span", { style: { wordBreak: "break-all", whiteSpace: "pre-wrap", color: isErr ? "var(--dsw-alias-state-error-primary,#f85149)" : "var(--dsw-alias-label-primary,#e6edf3)" } }, d.v)
            )
          })
        }
        return React.createElement("div", { key: logId, className: "dsh-wh-log-item" },
          React.createElement("div", {
            className: "dsh-wh-log-row",
            onClick: function () { toggleLog(logId) },
            style: { cursor: "pointer" }
          },
            React.createElement("span", { className: "dsh-wh-log-chev" + (isOpen ? " open" : "") }, "▸"),
            React.createElement("span", { style: { minWidth: "120px", flex: "none" } }, String(log.time || "")),
            React.createElement("span", { style: { minWidth: "72px", flex: "none", fontFamily: "monospace", fontSize: "11px", color: "var(--dsw-alias-brand-primary,#4c8bf5)" } }, typeCn),
            React.createElement("span", { className: sc, style: { minWidth: "44px", flex: "none", textAlign: "center" } }, st),
            React.createElement("span", { style: { flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "12px", color: "var(--dsw-alias-label-secondary,#8b949e)" } }, String(log.url || "")),
            log.error ? React.createElement("span", { className: "dsh-wh-err" }, "✕") : null
          ),
          isOpen ? React.createElement("div", { className: "dsh-wh-log-detail" }, detailRows) : null
        )
      })

      var logsTab = React.createElement("div", { style: { display: "flex", flexDirection: "column", gap: "12px" } },
        React.createElement("div", { className: "dsh-wh-row", style: { justifyContent: "space-between", marginBottom: "8px" } },
          React.createElement("span", { className: "dsh-wh-hint" }, "共 " + logs.length + " 条记录"),
          React.createElement("button", { className: "dsh-wh-btn", onClick: handleClearLogs }, "清空")
        ),
        logRows.length > 0 ? logRows : React.createElement("p", { className: "dsh-wh-hint" }, "暂无发送记录")
      )

      // ── 字段详情弹窗 ─────────────────────────────────────────
      var fieldsModal = showFieldsModal ? React.createElement("div", { className: "dsh-wh-overlay", onClick: function () { setShowFieldsModal(false) } },
        React.createElement("div", { className: "dsh-wh-modal", onClick: function (e) { e.stopPropagation() } },
          React.createElement("div", { className: "dsh-wh-modal-head" },
            React.createElement("h3", null, "字段详情（点击复制）"),
            React.createElement("button", { className: "dsh-wh-modal-close", onClick: function () { setShowFieldsModal(false) } }, "✕")
          ),
          React.createElement("div", { className: "dsh-wh-modal-body" },
            AVAILABLE_VARS.map(function (v) {
              return React.createElement(VarCopyItem, { key: v.name, name: v.name, desc: v.desc })
            })
          )
        )
      ) : null

      // ── 主布局 ────────────────────────────────────────────────
      return React.createElement("div", { className: "dsh-wh-panel" },
        React.createElement("style", null, CSS),
        React.createElement("div", { className: "dsh-wh-tabs" },
          React.createElement("div", { className: "dsh-wh-tab" + (activeTab === "config" ? " dsh-wh-tab-active" : ""), onClick: function () { setActiveTab("config") } }, "配置"),
          React.createElement("div", { className: "dsh-wh-tab" + (activeTab === "logs" ? " dsh-wh-tab-active" : ""), onClick: function () { setActiveTab("logs") } }, "日志")
        ),
        activeTab === "config" ? configTab : logsTab,
        fieldsModal
      )
    }

    // ── 可复制占位符行 ─────────────────────────────────────────
    function VarCopyItem(props) {
      var copiedState = React.useState(false)
      var copied = copiedState[0]
      var setCopied = copiedState[1]
      var doCopy = function () {
        var text = props.name
        if (navigator && navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            setCopied(true)
            setTimeout(function () { setCopied(false) }, 1200)
          })
        }
      }
      return React.createElement("div", { className: "dsh-wh-var-item", onClick: doCopy },
        React.createElement("span", { className: "dsh-wh-var-name" }, props.name),
        React.createElement("span", { className: "dsh-wh-var-desc" }, props.desc),
        React.createElement("span", { className: "dsh-wh-copy-hint" }, copied ? "已复制" : "")
      )
    }

    // ── apply ───────────────────────────────────────────────────
    function apply(ctx) {
      var slots = ctx.get("slots")
      if (!slots) return

      // Inject CSS via a style element
      var styleEl = document.createElement("style")
      styleEl.textContent = CSS
      styleEl.id = "dsh-wh-style"
      document.head.appendChild(styleEl)

      // 设置导航图标：label 返回 [自定义图标 + 文本]，并隐藏 DSH 默认齿轮
      var navClass = "dsh-wh-nav"
      var iconStyleEl = document.createElement("style")
      iconStyleEl.textContent = "button:has(." + navClass + ") > :first-child { display: none !important; }"
      iconStyleEl.dataset.plugin = NS
      document.head.appendChild(iconStyleEl)

      var AgentPresetIcon = (prim && prim.IconAgentPresetOutline16) ? prim.IconAgentPresetOutline16 : null
      var navLabel = function () {
        if (AgentPresetIcon) {
          return React.createElement("span", { className: navClass, style: { display: "inline-flex", alignItems: "center", gap: "8px" } },
            React.createElement(AgentPresetIcon, { size: 16 }),
            React.createElement("span", null, "Webhook 通知")
          )
        }
        return "Webhook 通知"
      }

      var scope = ctx.settingsScope.bind({ namespace: NS })

      slots.inject("settings.section", function () {
        return slots.register(
          { name: "settings.section", id: "webhook-notifier", order: 50, label: navLabel },
          function (props) {
            return React.createElement(WebhookSettingsPage, Object.assign({}, props, { scope: scope }))
          }
        )
      })
    }

    module.exports = { apply: apply, inject: ["slots", "settingsScope"] }
    return module.exports
  }
})