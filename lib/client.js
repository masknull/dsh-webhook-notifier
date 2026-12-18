// dsh-webhook-notifier — browser half
// Settings page under "设置 → Webhook 通知"
// Config access is a runtime capability probe: settingsScope (0.1.5) or configForms (0.1.7);
// fetch is used for logs/test.

window.__ModuleLoader__.load({
  id: "dsh-webhook-notifier",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports

    var React = require("react")
    var prim = null
    try { prim = require("@deepseek-ai/dsh-client-ui-primitives/client") } catch (e) {}

    var NS = "webhook-notifier"
    var API_BASE = "/dsh-webhook-notifier"
    // 0.1.7 的配置面 key 语义：configForms.get(entryId) 取的是 **profile 条目 id**
    // （0.1.5 的 settingsScope.bind 取的是插件自注册 namespace）。
    // 本插件在 profile 里的条目 id 见自己的 cordis.patch.yml（id: dsh-webhook-notifier），
    // 与包名同名，故默认取包名。
    // （自有配置迁移后这两个宿主服务已不再参与读写，常量保留供文档对照。）
    var ENTRY_ID = "dsh-webhook-notifier"

    /**
     * 插件自有配置的浏览器半 scope：接口与宿主设置控制器一致
     * （getSnapshot / subscribe / set / unset / mutate），卡片代码零改动。
     *
     * 一次保存把 9 个字段合成一个 POST：宿主做一次原子文件写并回一份权威快照，
     * 不存在 9 次 profile patch，也没有保存中途的 describe 回冲覆盖表单。
     */
    var OwnSettingsScope = (function () {
      function OwnSettingsScope(url) {
        this.url = url
        this.document = undefined
        this.listeners = new Set()
        this.snapshot = { status: "loading", value: undefined, base: undefined, user: undefined, writable: true }
        this.revision = 1
      }

      OwnSettingsScope.prototype.request = function (init) {
        return fetch(this.url, Object.assign({ credentials: "same-origin" }, init))
          .then(function (res) { return res.json().catch(function () { return undefined }).then(function (v) {
            if (!res.ok) {
              var msg = v && typeof v === "object" && "error" in v ? String(v.error) : "HTTP " + res.status
              throw new Error(msg)
            }
            if (!v || typeof v !== "object" || !("value" in v)) throw new Error("settings face answered an invalid document")
            return v
          }) })
      }

      OwnSettingsScope.prototype.load = function () {
        var self = this
        return this.request({ headers: { accept: "application/json" } })
          .then(function (doc) { self.document = doc; self.publish(); return doc.value })
          .catch(function () { return undefined })
      }

      OwnSettingsScope.prototype.getSnapshot = function () { return this.snapshot }

      OwnSettingsScope.prototype.subscribe = function (listener) {
        var self = this
        this.listeners.add(listener)
        return function () { self.listeners.delete(listener) }
      }

      OwnSettingsScope.prototype.set = function (field, value) {
        var patch = {}
        patch[field] = value
        return this.patch(patch)
      }

      OwnSettingsScope.prototype.unset = function (field) {
        var patch = {}
        patch[field] = null
        return this.patch(patch)
      }

      /** 一次批量写（保存按钮走这里：一个请求写全部字段）。 */
      OwnSettingsScope.prototype.mutate = function (ops) {
        var patch = {}
        for (var op of ops) {
          if (op && op.op === "set" && Array.isArray(op.path) && op.path.length === 1) patch[op.path[0]] = op.value
        }
        return this.patch(patch)
      }

      OwnSettingsScope.prototype.patch = function (patch) {
        var self = this
        var key = this.document && this.document.key
        if (key === undefined) return Promise.resolve(false)
        return this.request({
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Webhook-Notifier-Settings-Key": key },
          body: JSON.stringify(patch),
        }).then(function (doc) {
          self.document = doc
          self.revision += 1
          self.publish()
          return true
        }).catch(function () { return false })
      }

      OwnSettingsScope.prototype.publish = function () {
        this.snapshot = {
          status: this.document === undefined ? "loading" : "ready",
          value: this.document ? this.document.value : undefined,
          base: this.document ? this.document.base : undefined,
          user: this.document ? this.document.user : undefined,
          writable: true,
          revision: this.revision,
        }
        for (var l of this.listeners) l()
      }

      return OwnSettingsScope
    })()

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
      // 下拉选择框：与宿主「设置-通用设置」的 selector 逐规则对齐
      // （dsh-client-ui-chat 的 DisclosureRow/Selector：36px 高、18px 圆角、
      //  bg-module-platform 底、inline-flex、gap 12、hover 变 interactive-bg-hover），
      // chevron 与宿主 primitives 的 IconChevronDownOutline 逐字节一致
      // （14×14 / viewBox 0 0 16 16 / stroke 1 / currentColor）。
      // 有宿主 Menu 时 chevron 是 trigger 的 flex 子元素（gap 12）；降级到
      // 原生 select 时它是 wrapper 上的绝对定位层（select 自身 appearance:none）。
      + ".dsh-wh-selector{position:relative;display:inline-flex;align-items:center}"
      + ".dsh-wh-select{height:36px;background:var(--dsw-alias-bg-module-platform,#21262d);color:var(--dsw-alias-label-primary,#e6edf3);font:inherit;border:none;border-radius:18px;padding:0 14px;font-size:14px;line-height:22px;cursor:pointer;display:inline-flex;align-items:center;gap:12px}"
      + ".dsh-wh-select:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(255,255,255,.06))}"
      + ".dsh-wh-select:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4c8bf5);outline-offset:-2px}"
      + ".dsh-wh-select-native{appearance:none;-webkit-appearance:none;padding-right:34px}"
      + ".dsh-wh-selector-chevron{flex:none;display:inline-flex;align-items:center;color:var(--dsw-alias-label-secondary,#8b949e);pointer-events:none}"
      + ".dsh-wh-selector-native .dsh-wh-selector-chevron{position:absolute;right:12px}"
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
      { name: "{{userMessage}}", desc: "用户最后一条消息" },
      { name: "{{assistantMessage}}", desc: "AI 最后一条回复" },
      { name: "{{createdAt}}", desc: "会话创建时间" }
    ]

    var TRIGGER_META = [
      { key: "turnComplete", label: "AI 回合完成时" },
      { key: "approvalRequest", label: "权限申请时 (approval)" },
      { key: "userQuestion", label: "AI 提问时" },
      { key: "agentError", label: "AI 出错时" },
      { key: "agentRunning", label: "AI 开始运行时" }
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

    // scope 不可用（只读降级）时的展示初值，对齐 host 侧 Config 的默认值
    var READONLY_DEFAULTS = {
      enabled: false,
      triggers: {},
      method: "POST",
      contentType: "json",
      bodyMode: "fields",
      customText: "",
      url: "",
      headers: [],
      fields: {}
    }

    // ── Collapsible card ────────────────────────────────────────
    // 折叠箭头:与 dsh-qoder-connect / dsh-workbuddy-connect 卡片逐字节相同的
    // 实心轮廓(复刻宿主内置卡片的 14px chevron)。0.1.7 的
    // dsh-client-ui-primitives 已不再导出 IconChevronDownOutline14,原来的
    // 探测式取用在 0.1.7 上退化成 ▶/▼ 文本符号,与同列表的其它卡片不一致;
    // 改为内联同一条 path,三个插件的卡片箭头保持像素一致。
    function ChevronDownIcon() {
      return React.createElement("svg", { width: 14, height: 14, viewBox: "0 0 14 14", fill: "none", xmlns: "http://www.w3.org/2000/svg", "aria-hidden": true },
        React.createElement("path", { d: "M11.8486 5.5L11.4238 5.92383L8.69727 8.65137C8.44157 8.90706 8.21562 9.13382 8.01172 9.29785C7.79912 9.46883 7.55595 9.61756 7.25 9.66602C7.08435 9.69222 6.91565 9.69222 6.75 9.66602C6.44405 9.61756 6.20088 9.46883 5.98828 9.29785C5.78438 9.13382 5.55843 8.90706 5.30273 8.65137L2.57617 5.92383L2.15137 5.5L3 4.65137L3.42383 5.07617L6.15137 7.80273C6.42595 8.07732 6.59876 8.24849 6.74023 8.3623C6.87291 8.46904 6.92272 8.47813 6.9375 8.48047C6.97895 8.48703 7.02105 8.48703 7.0625 8.48047C7.07728 8.47813 7.12709 8.46904 7.25977 8.3623C7.40124 8.24849 7.57405 8.07732 7.84863 7.80273L10.5762 5.07617L11 4.65137L11.8486 5.5Z", fill: "currentColor" }))
    }
    /**
     * 下拉选择框，样式与宿主「设置-通用设置」的 selector 对齐。
     *
     * 有宿主 Menu 组件时是**真菜单**：trigger button（aria-haspopup /
     * aria-expanded，官方 36px/18px 圆角/bg-module-platform 视觉）+ 宿主 Menu
     * 弹出列表（键盘上下/Enter/Escape、外部点击关闭、选中 ✓、定位全部由
     * primitives 承担，样式即官方 Menu.module.css）。
     *
     * 宿主没有 Menu（0.1.5 的 primitives 未导出）时退回原生 <select>：
     * 关掉 appearance， chevron 用同款 IconChevronDownOutline path 补箭头。
     * 两条路径 hooks 顺序一致（useState 恒在最前），切换不违反 Hook 规则。
     */
    var PrimitivesMenu = prim && typeof prim.Menu === "function" ? prim.Menu : null
    function SelectorChevronIcon() {
      return React.createElement("svg", { width: 14, height: 14, viewBox: "0 0 16 16", fill: "none", xmlns: "http://www.w3.org/2000/svg", "aria-hidden": true, strokeWidth: 1 },
        React.createElement("path", { d: "M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6", stroke: "currentColor" }))
    }
    function Selector(props) {
      var openState = React.useState(false)
      var open = openState[0], setOpen = openState[1]
      var chevron = React.createElement("span", { className: "dsh-wh-selector-chevron" }, React.createElement(SelectorChevronIcon))
      var options = []
      var labels = {}
      React.Children.forEach(props.children, function (child) {
        if (!child || !child.props) return
        options.push({ id: child.props.value, label: child.props.children })
        labels[child.props.value] = child.props.children
      })
      if (PrimitivesMenu === null) {
        // 降级：原生 select（视觉对齐，交互用系统菜单）
        return React.createElement("span", { className: "dsh-wh-selector dsh-wh-selector-native" },
          React.createElement("select", {
            className: "dsh-wh-select dsh-wh-select-native",
            value: props.value,
            onChange: function (e) { props.onChange(e.target.value) }
          }, props.children),
          chevron
        )
      }
      var trigger = React.createElement("button", {
        type: "button",
        className: "dsh-wh-select",
        "aria-haspopup": "menu",
        "aria-expanded": open,
        onClick: function () { setOpen(!open) }
      }, labels[props.value] !== undefined ? labels[props.value] : String(props.value), chevron)
      return React.createElement(PrimitivesMenu, {
        open: open,
        anchor: trigger,
        align: "start",
        side: "bottom",
        items: options,
        selectedId: props.value,
        onSelect: function (id) { props.onChange(id); setOpen(false) },
        onClose: function () { setOpen(false) }
      })
    }
    function CollapsibleCard(props) {
      var title = props.title
      var collapsed = !!props.collapsed
      var onToggle = props.onToggle
      var cardClass = "dsh-wh-card" + (collapsed ? "" : " dsh-wh-card-open")
      var chevClass = "dsh-wh-chevron" + (collapsed ? "" : " dsh-wh-chevron-open")
      var chevronEl = React.createElement("span", { className: chevClass }, React.createElement(ChevronDownIcon))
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
      // 配置面控制器：优先用 apply 时探测到的；若那时提供方还没 apply，则在渲染时再探一次
      var scope = props.scope || (props.resolveScope ? props.resolveScope() : undefined)
      // 两版配置面服务都探不到 → 只读降级：不崩溃、不抛错，插件本体照常运行
      var scopeReady = !!scope

      // 从配置面读取配置
      var snap = scopeReady ? scope.getSnapshot() : null
      var initialCfg = (snap && snap.value) || (scopeReady ? {} : READONLY_DEFAULTS)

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

      // 订阅配置面变化（scope 不可用时跳过；scope 迟到时因依赖变化会重建订阅）
      // 保存进行中跳过回冲：一次保存会触发多轮 describe 通知，中途用"部分态"快照
      // 整体覆盖表单会把用户尚未写到的字段冲掉（UI 配置被覆盖的根因）。
      var savingRef = React.useRef(false)
      React.useEffect(function () {
        if (!scope) return
        var sync = function () {
          if (savingRef.current) return
          var s = scope.getSnapshot()
          if (s && s.value) setConfig(s.value)
        }
        sync()
        return scope.subscribe(sync)
      }, [scope])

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

      // 保存：一次 mutate 批量写全部字段（不要在循环里逐字段 set —— 那会对 9 个
      // 字段发 9 次 /api/settings/mutate，每笔都触发一次 profile 重载与全树
      // describe 回冲）。保存期间 sync 被 savingRef 挡住，结束后用最终快照对齐一次。
      // 逐字段 set 仅作为旧宿主（无 mutate 方法）的降级路径保留。
      var handleSave = async function () {
        if (!scope || savingRef.current) return
        savingRef.current = true
        try {
          var keys = Object.keys(config)
          if (typeof scope.mutate === "function") {
            var ops = keys.map(function (k) {
              return { op: "set", path: [k], value: config[k] }
            })
            await scope.mutate(ops)
          } else {
            for (var k of keys) {
              try { await scope.set(k, config[k]) } catch (e) {}
            }
          }
          var s = scope.getSnapshot()
          if (s && s.value) setConfig(s.value)
          setSaved(true)
        } finally {
          savingRef.current = false
        }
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
            React.createElement(Selector, {
              value: config.method,
              onChange: function (v) { update({ method: v }) }
            },
              React.createElement("option", { value: "GET" }, "GET"),
              React.createElement("option", { value: "POST" }, "POST")
            ),
            config.method === "POST" ? React.createElement(React.Fragment, null,
              React.createElement("label", { className: "dsh-wh-label", style: { minWidth: "60px" } }, "Body"),
              React.createElement(Selector, {
                value: config.contentType,
                onChange: function (v) { update({ contentType: v }) }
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
            React.createElement(Selector, {
              value: config.bodyMode || "fields",
              onChange: function (v) { update({ bodyMode: v }) }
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
            var tg = Object.assign({ turnComplete: true, approvalRequest: false, userQuestion: false, agentError: false, agentRunning: false }, config.triggers || {})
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
          React.createElement("button", {
            className: "dsh-wh-btn dsh-wh-btn-primary",
            onClick: handleSave,
            disabled: !scopeReady,
            style: scopeReady ? null : { opacity: "0.5", cursor: "not-allowed" }
          }, saved ? "✓ 已保存" : "💾 保存"),
          React.createElement("button", { className: "dsh-wh-btn", onClick: handleTest }, "🔍 测试发送"),
          React.createElement("button", { className: "dsh-wh-btn", onClick: function () { setShowFieldsModal(true) } }, "📋 字段详情")
        ),
        // scope 缺失时的只读提示（插件本体照常运行，日志与测试发送不受影响）
        scopeReady ? null : React.createElement("p", { className: "dsh-wh-hint" },
          "当前宿主未提供配置服务（settingsScope / configForms 均不可用），配置在此只读展示；插件仍按 cordis 配置运行。"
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

      // 设置导航图标：直接内联（0.1.5 宿主 dsh-client-ui-primitives 的
      // IconAgentPresetOutline16 原始 path 数据）。不再从宿主图标包探测：
      // 0.1.7 已删除 Outline16 命名（只剩 Outline 系），探测式会退化成齿轮/纯文本；
      // 内联后 0.1.5 与 0.1.7 的图标完全一致，且不受宿主版本影响。
      var AgentPresetIcon = function AgentPresetIconRef() {
        return React.createElement("svg", {
          width: 16, height: 16, viewBox: "0 0 16 16", fill: "none",
          xmlns: "http://www.w3.org/2000/svg", "aria-hidden": true
        },
          React.createElement("mask", {
            id: "mask0_agent_preset_16", maskUnits: "userSpaceOnUse", x: 0, y: 0, width: 16, height: 16
          },
            React.createElement("rect", { width: 16, height: 16, fill: "white" }),
            React.createElement("circle", { cx: 7.9995, cy: 3.28319, r: 1.712, fill: "black" }),
            React.createElement("circle", { cx: 3.51122, cy: 11.3855, r: 1.712, fill: "black" }),
            React.createElement("circle", { cx: 12.4878, cy: 11.3855, r: 1.712, fill: "black" })
          ),
          React.createElement("path", {
            mask: "url(#mask0_agent_preset_16)",
            d: "M12.2881 11.0425C12.6002 11.3723 13.0413 11.5786 13.5312 11.5786L13.5342 11.5776C13.1476 12.3233 12.6119 12.9785 11.9639 13.5005C10.9327 14.3309 9.6199 14.8286 8.19336 14.8286C7.29864 14.8285 6.45056 14.6313 5.6875 14.2808C6.08309 14.0281 6.36707 13.6189 6.45215 13.1392C6.99022 13.3561 7.57767 13.476 8.19336 13.4761C9.30019 13.4761 10.3157 13.0915 11.1152 12.4478C11.5935 12.0626 11.9924 11.5848 12.2881 11.0425ZM4.14746 4.36475C4.25569 4.83228 4.55488 5.2247 4.95898 5.4585C4.07956 6.30639 3.53144 7.49605 3.53125 8.81396C3.53125 9.69534 3.77613 10.5202 4.20117 11.2231C3.74959 11.3817 3.38395 11.7232 3.19531 12.1597C2.5541 11.2032 2.17969 10.052 2.17969 8.81396C2.17989 7.05087 2.93868 5.4646 4.14746 4.36475ZM8.19336 2.80029C8.85717 2.80029 9.49784 2.90834 10.0967 3.10791C12.3237 3.85044 13.9725 5.86061 14.1846 8.28369C13.9832 8.20048 13.7627 8.15382 13.5312 8.15381C13.2802 8.15381 13.042 8.20907 12.8271 8.30615C12.6281 6.47264 11.3666 4.95616 9.66895 4.39014C9.2063 4.236 8.70989 4.15186 8.19336 4.15186C7.96112 4.15189 7.7329 4.16981 7.50977 4.20264C7.51947 4.12886 7.52637 4.05348 7.52637 3.97705C7.52628 3.56604 7.3811 3.18914 7.13965 2.89404C7.48183 2.83352 7.83381 2.80033 8.19336 2.80029Z",
            fill: "currentColor"
          }),
          React.createElement("path", {
            d: "M9.1123 3.28271C9.11205 2.66858 8.61322 2.17041 7.99902 2.17041C7.38504 2.17067 6.88697 2.66874 6.88672 3.28271C6.88672 3.89691 7.38489 4.39574 7.99902 4.396C8.61338 4.396 9.1123 3.89707 9.1123 3.28271ZM10.3115 3.28271C10.3115 4.55981 9.27612 5.59521 7.99902 5.59521C6.72214 5.59496 5.6875 4.55965 5.6875 3.28271C5.68776 2.00599 6.7223 0.971447 7.99902 0.971191C9.27596 0.971191 10.3113 2.00584 10.3115 3.28271Z",
            fill: "currentColor"
          }),
          React.createElement("path", {
            d: "M4.62402 11.385C4.62377 10.7709 4.12494 10.2727 3.51074 10.2727C2.89676 10.273 2.39869 10.771 2.39844 11.385C2.39844 11.9992 2.89661 12.498 3.51074 12.4983C4.1251 12.4983 4.62402 11.9994 4.62402 11.385ZM5.82324 11.385C5.82324 12.6621 4.78784 13.6975 3.51074 13.6975C2.23386 13.6973 1.19922 12.6619 1.19922 11.385C1.19947 10.1083 2.23402 9.07374 3.51074 9.07349C4.78768 9.07349 5.82299 10.1081 5.82324 11.385Z",
            fill: "currentColor"
          }),
          React.createElement("path", {
            d: "M13.6006 11.385C13.6003 10.7709 13.1015 10.2727 12.4873 10.2727C11.8733 10.273 11.3753 10.771 11.375 11.385C11.375 11.9992 11.8732 12.498 12.4873 12.4983C13.1017 12.4983 13.6006 11.9994 13.6006 11.385ZM14.7998 11.385C14.7998 12.6621 13.7644 13.6975 12.4873 13.6975C13.2104 13.6973 10.1758 12.6619 10.1758 11.385C10.176 10.1083 11.2106 9.07374 12.4873 9.07349C13.7642 9.07349 14.7995 10.1081 14.7998 11.385Z",
            fill: "currentColor"
          })
        )
      }
      var navLabel = function () {
        return React.createElement("span", { className: navClass, style: { display: "inline-flex", alignItems: "center", gap: "8px" } },
          React.createElement(AgentPresetIcon),
          React.createElement("span", null, "Webhook 通知")
        )
      }

      // ── 配置面：必须用 ctx.inject 服务回调，绝不可用属性探测 ─────────
      // cordis 对"未注入服务的属性访问"会直接抛错：
      //   0.1.7 的 cordis lib/index.js:676 `cannot get property "${prop}" without inject`
      // 因此 `if (ctx.settingsScope)` 这种写法在 0.1.7 上会让本 entry 激活失败
      // （实测现象：web boot: dsh-webhook-notifier: failed）。
      // 两个服务在任一宿主上只有一个存在，回调天然互斥；服务缺失时回调不执行，
      // 插件本体照常运行（挂起只发生在声明式静态 inject，那正是本次修掉的问题）。
      //   0.1.5：settingsScope（按插件自注册 namespace 绑定）
      //   0.1.7：settingsScope 已移除，改为 configForms（按 profile 条目 id 取用）
      // 两个控制器接口一致（getSnapshot / subscribe / set / unset / mutate），调用侧无需分支。
      var mountSettingsSection = function (scope) {
        slots.inject("settings.section", function () {
          return slots.register(
            { name: "settings.section", id: "webhook-notifier", order: 50, label: navLabel },
            function (props) {
              return React.createElement(WebhookSettingsPage, Object.assign({}, props, { scope: scope }))
            }
          )
        })
      }

      // 插件自有配置（<profile>/.dsh-webhook-notifier/settings.json）：两条宿主线的
      // 读写都走宿主半的 settings face，不再经过 settingsScope / configForms。
      // 0.1.7 的 configForms 每次写入都会整树 reconcile + fiber 热重载（9 个字段
      // 就是 9 次，约 1~1.5 秒每次，且中途 describe 回冲覆盖表单）；自有文件一次
      // 原子写 + 单次响应，无回冲风暴。
      var ownScope = new OwnSettingsScope(API_BASE + "/settings")
      void ownScope.load()
      mountSettingsSection(ownScope)
    }

    module.exports = { apply: apply, inject: ["slots"] }
    return module.exports
  }
})