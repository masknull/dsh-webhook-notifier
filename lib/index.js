// dsh-webhook-notifier — host half
// Sends webhook notifications on configurable trigger scenarios:
//   turnComplete / approvalRequest / userQuestion / agentError / agentRunning
// Config is managed via DSH settings (schemastery schema).
// Logs are kept in memory and exposed via a REST endpoint.

import Schema from "@deepseek-ai/schemastery"

export const name = "dsh-webhook-notifier"
// "webServer" 必须显式声明：0.1.7 的 cordis 对未注入服务的属性访问会直接抛错
// （`cannot get property "webServer" without inject`），那会让整个 entry 激活
// 失败；0.1.5 的 ctx.get 对未 active 服务返回 undefined，行为宽容。两版都以
// 回调式注入读取才是安全的（服务缺失时回调不执行，插件本体照常运行）。
export const inject = ["settings", "webServer"]

const NS = "webhook-notifier"
const LOG_CAP = 100
/**
 * 0.1.5 宿主给本插件 settings section 起的名字。0.1.7 平台只导入名字与 profile
 * entry id 相同的 section，本插件的条目叫 `dsh-webhook-notifier`，所以旧 section
 * 被拒，只能由插件自己从 legacy 文档里读（见 readLegacySections）。
 */
const LEGACY_NAMESPACES = ["webhook-notifier"]
/** js-yaml 的 load（动态导入后就绪；缺包时保持 undefined，legacy 层整体跳过）。 */
let yamlLoad
const logs = []

// ── schemastery schema ──────────────────────────────────────────
// 0.1.7 下"用户可编辑字段"必须标 .volatile()：宿主据此把字段投影成设置表单，
// 并按 volatile 路径校验写入。0.1.5 的 schemastery 没有 volatile 方法
// → 只能运行时探测后再标，无条件调用会让 0.1.5 直接 TypeError。
const volatile = (field) => (typeof field.volatile === "function" ? field.volatile() : field)

// 注意：volatile 不能嵌套在另一个 volatile 里，数组 / 联合类型的内部也不允许标 volatile
// （schemastery 的 validateVolatileSchema 会把这些子节点标记为 blocked 后抛错）
// → 只能给 Config 的**顶层字段**标；顶层字段正是客户端设置页 set() 能写的路径。
const _field = (enabled, tmpl) =>
  Schema.object({
    enabled: Schema.boolean().default(enabled),
    template: Schema.string().default(tmpl)
  }).default({ enabled, template: tmpl })

const _trigger = (enabled) => Schema.boolean().default(enabled)

// 导出给 Loader：0.1.7 的设置服务按 profile 条目 id 投影**条目自己的 Config**，
// 没有这个导出就没有 volatile 字段，也拿不到组合配置解析后的默认值。
export const Config = Schema.object({
  enabled: volatile(Schema.boolean().default(false)),
  triggers: volatile(Schema.object({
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
  })),
  method: volatile(Schema.union(["GET", "POST"]).default("POST")),
  contentType: volatile(Schema.union(["json", "form"]).default("json")),
  bodyMode: volatile(Schema.union(["fields", "text"]).default("fields")),
  customText: volatile(Schema.string().default("")),
  url: volatile(Schema.string().default("")),
  headers: volatile(Schema.array(
    Schema.object({
      key: Schema.string().default(""),
      value: Schema.string().default("")
    })
  ).default([])),
  fields: volatile(Schema.object({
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
  }))
})

// ── 配置读取（插件自有文件）─────────────────────────────────────
/** 读一个配置字段：0.1.7 的 volatile 引用用 .get()，0.1.5 的普通值直接返回。 */
function readField(config, field) {
  const v = config?.[field]
  return v !== null && typeof v === "object" && typeof v.get === "function" ? v.get() : v
}

/** loopback 守卫：Host/Origin 都必须是本机（与 probe 路由同规则）。 */
function trustedRequest(req) {
  const host = req.headers.host ?? ""
  const origin = req.headers.origin
  if (!/^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(String(host))) return false
  return origin === undefined || /^https?:\/\/(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?$/i.test(String(origin))
}

/** 每进程一次的设置面写钥匙（随 GET 下发，POST 用它鉴权）。 */
let settingsControlKey = null
function controlKey() {
  if (settingsControlKey === null) {
    settingsControlKey = randomBytes(24).toString("hex")
  }
  return settingsControlKey
}

/**
 * The schema defaults, READ from the Config itself rather than restated.
 *
 * A hand-written default table is a second source of truth that drifts, and
 * the drift is silent and destructive here: the seed rule below uses it to
 * tell "the entry carries a real override" from "the entry is only serving
 * its default". When the table disagrees with the schema (a `triggers` default
 * written as five trues while the schema ships one, a `fields` default written
 * as `{}` while the schema ships twelve templates), the schema's own defaults
 * get classified as overrides and the legacy document can never win — which
 * is exactly how this plugin's triggers and fields stopped syncing from
 * settings.yaml. `validate({})` is the only authority.
 */
/**
 * The schema defaults, READ off each field's own `meta.default`.
 *
 * Two ways this was got wrong before, both silent and both destructive:
 *
 *  - a hand-written table drifted from the schema, so the schema's own
 *    defaults were classified as real overrides and the legacy settings.yaml
 *    could never win;
 *  - `Config['~standard'].validate({})` was tried next, and on this
 *    schemastery it answers with hollow `{}` per field instead of applying the
 *    defaults — which is worse than nothing, because it looks like it worked.
 *
 * Walking `Config.dict` for `meta.default` is the only honest source: it is
 * the value schemastery itself substituted during validation, and a field
 * without a declared default simply stays absent (the read sites fall back to
 * the composition entry, as before).
 */
const SCHEMA_DEFAULTS = (() => {
  const out = {}
  try {
    for (const [key, field] of Object.entries(Config.dict ?? {})) {
      const fallback = field?.meta?.default
      if (fallback !== undefined) out[key] = fallback
    }
  } catch {
    // An unreadable schema leaves the map partial: every field then reads as
    // "no default", which keeps the entry authoritative — the pre-migration
    // behaviour — rather than guessing.
  }
  return out
})()

/** 设置补丁的 schema 级校验；返回拒绝原因，或 undefined 表示通过。 */
function validateSettingsPatch(patch) {
  for (const [field, value] of Object.entries(patch)) {
    if (!CONFIG_FIELDS.includes(field)) return `unknown field ${field}`
    if (value === null) continue
    switch (field) {
      case "enabled":
        if (typeof value !== "boolean") return `${field} must be a boolean`
        break
      case "method":
        if (value !== "GET" && value !== "POST") return `${field} must be GET or POST`
        break
      case "contentType":
        if (value !== "json" && value !== "form") return `${field} must be json or form`
        break
      case "bodyMode":
        if (value !== "fields" && value !== "text") return `${field} must be fields or text`
        break
      case "customText":
      case "url":
        if (typeof value !== "string") return `${field} must be a string`
        break
      case "triggers":
      case "fields":
        if (typeof value !== "object" || value === null || Array.isArray(value)) return `${field} must be an object`
        break
      case "headers":
        if (!Array.isArray(value)) return `${field} must be an array`
        break
    }
  }
  return undefined
}

// Config 的顶层字段（0.1.7 下都标了 volatile，读取必须经 readField 解包）
const CONFIG_FIELDS = ["enabled", "triggers", "method", "contentType", "bodyMode", "customText", "url", "headers", "fields"]

import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { randomBytes } from "node:crypto"

/** 保留记账键：设置卡写过的次数（区分"文件里是迁移种子"与"用户实编辑"）。 */
const WRITE_MARK = "__writes"

/** 数据目录名（与凭证、日志同目录约定一致）。 */
const DATA_DIR_NAME = ".dsh-webhook-notifier"
const SETTINGS_FILE_NAME = "settings.json"
const DATA_DIR_ENV = "DSH_WEBHOOK_NOTIFIER_DATA_DIR"
const PACKAGE_NAME = "dsh-webhook-notifier"

/** 解析 $DSH_HOME（与宿主一致，不引入宿主包）。 */
function dshHome() {
  const fromEnv = (process.env.DSH_HOME || "").trim()
  if (fromEnv) return fromEnv
  return join(homedir(), ".dsh")
}

/** 本包自身根目录（checkout 或 profile 的 node_modules 副本）。 */
function packageRoot() {
  return fileURLToPath(new URL(".", import.meta.url)).replace(/[\\/]lib$/, "")
}

/** 目录的 package.json 是否声明本包。 */
function declaredBy(dir, packageName) {
  try {
    const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
    const deps = { ...manifest.dependencies, ...manifest.devDependencies }
    return typeof deps?.[packageName] === "string"
  } catch {
    return false
  }
}

/**
 * 拥有本插件数据的 profile：$DSH_HOME/profiles 下声明本包的那个（多个时取
 * link 解析到本包的那个）。环境变量可整体覆盖（测试用）。
 */
function discoverProfileDir() {
  const override = (process.env[DATA_DIR_ENV] || "").trim()
  if (override) return override
  const root = join(dshHome(), "profiles")
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return dshHome()
  }
  const candidates = entries
    .filter((e) => e.isDirectory() || e.isSymbolicLink())
    .map((e) => join(root, e.name))
    .filter((dir) => declaredBy(dir, PACKAGE_NAME))
  if (candidates.length === 0) return dshHome()
  if (candidates.length === 1) return candidates[0]
  const own = packageRoot()
  const linked = candidates.find((dir) => {
    try {
      return realpathSync(join(dir, "node_modules", PACKAGE_NAME)) === realpathSync(own)
    } catch {
      return false
    }
  })
  return linked ?? candidates[0]
}

/** 插件数据目录。 */
function dataDir() {
  return join(discoverProfileDir(), DATA_DIR_NAME)
}

/** 设置文件绝对路径。 */
function settingsFilePath() {
  return join(dataDir(), SETTINGS_FILE_NAME)
}

/** 读设置文件；不存在或损坏时返回 undefined。 */
function readSettingsFile() {
  const path = settingsFilePath()
  if (!existsSync(path)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"))
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : undefined
  } catch {
    return undefined
  }
}

/** 原子写设置文件（tmp + rename）。 */
function writeSettingsFile(values) {
  const file = settingsFilePath()
  mkdirSync(join(file, ".."), { recursive: true })
  const tmp = `${file}.tmp`
  writeFileSync(tmp, `${JSON.stringify(values, null, 2)}\n`, "utf8")
  renameSync(tmp, file)
}

/**
 * 插件自有配置存储：`<profile>/.dsh-webhook-notifier/settings.json` 是唯一事实源。
 *
 * 为什么不用宿主设置通路：0.1.7 上每次 `settings.mutate` 都会经
 * `configEditor.edit` 走 profile patch —— 整树 reconcile + 插件 fiber 热重载
 * （约 1~1.5 秒）并刷新所有客户端镜像。一次保存 9 个字段就是 9 次这样的代价，
 * 而且中途的 describe 回冲会把用户还没写到的表单字段覆盖掉。
 */
class SettingsStore {
  constructor() {
    this.user = readSettingsFile() ?? {}
  }

  /** 设置卡是否写过（迁移窗口内 entry 仍权威，见 seed 规则）。 */
  get edited() {
    return typeof this.user[WRITE_MARK] === "number" && this.user[WRITE_MARK] > 0
  }

  /** 某字段有效值：文件里的用户值，否则调用方给的 schema 默认。 */
  value(field, fallback) {
    return Object.hasOwn(this.user, field) ? this.user[field] : fallback
  }

  /**
   * 应用一个补丁并落盘。
   * @param {object} patch 字段 → 值；null 表示清除该字段（回落默认）。
   * @param {boolean} [fromCard] 设置卡发起；此后文件即用户实编辑的权威。
   */
  patch(patch, fromCard = false) {
    const next = { ...this.user }
    for (const [field, value] of Object.entries(patch)) {
      if (value === null) delete next[field]
      else next[field] = value
    }
    if (fromCard) next[WRITE_MARK] = (typeof next[WRITE_MARK] === "number" ? next[WRITE_MARK] : 0) + 1
    writeSettingsFile(next)
    for (const key of Object.keys(this.user)) delete this.user[key]
    Object.assign(this.user, next)
    return this.user
  }

  values() {
    return this.user
  }
}

/** 读一份扁平化配置：自有文件优先，回落 entry config（迁移源）。 */
function readConfig(store, config) {
  const next = {}
  for (const key of CONFIG_FIELDS) {
    next[key] = Object.hasOwn(store.user, key) ? store.user[key] : readField(config, key)
  }
  return next
}

/**
 * 平台树最后一次重组的时刻（模块级，所有 apply 共享）。
 *
 * 0.1.5 settings.yaml 的导入在 Loader settle 之后逐 section 写同一个 patch，
 * 每次写都发这个事件。在那个窗口里清理本插件的行是徒劳——导入的下一个
 * section 会把它写回去——所以清理先等树安静下来。
 */
let lastConfigReloadAt = Date.now()

/** 等平台树安静（legacy 导入结束），或到截止时间。 */
async function waitForProfileQuiet() {
  const deadline = Date.now() + 120_000
  for (;;) {
    if (Date.now() - lastConfigReloadAt >= 5_000) return
    if (Date.now() >= deadline) return
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
}

/**
 * 从 entry config 删除本插件自己的顶层字段，行内其他插件的字段不动。
 *
 * 一次性，紧跟种子写入之后：entry 回到出厂状态，不再有第二事实源。回调以
 * INHERITED 为基底 + 行内外来键，平台的组合校验因此恒真，编辑器得以整块删除
 * 用户层（手写空对象会在 bundle 层仍带 config 时校验失败）。
 *
 * RETRIES：`configEditor.edit` 在 profile 的 package.json 锁下写盘，而同一次
 * 开机里每个做迁移的插件都抢这一把锁——四个姊妹插件同时播种实测一个成功、
 * 三个 "timed out waiting for the writer lock"。写是幂等的，退避重试（带抖动）
 * 正是让其余落地的关键。
 */
async function cleanupEntryConfig(ctx, config) {
  const attempts = 10
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      // 导入的写风暴握着本清理需要的锁，还会在我们眼皮底下把行写回去。第一次
      // 尝试前等它结束，之后退避重试。
      if (attempt === 0) await waitForProfileQuiet()
      else await new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 1_000))
      // configEditor 双路探测：本 ctx 直取（0.1.7 官方写法），失败再从 settings
      // 服务的 ownerContext（宿主根 ctx，configEditor 挂在那里）取。0.1.5 的依赖
      // 树上没有这个服务，两路都 undefined → 走下面的设置服务 replace 分支。
      const self = ctx
      const own = typeof self.get === "function"
        ? (function () { try { return self.get("configEditor") } catch { return undefined } })()
        : undefined
      const entry = self.fiber?.entry
      const fromSettings = own === undefined
        ? await new Promise((resolve) => {
            ctx.inject(["settings"], (sctx) => {
              const settings = sctx.settings
              const owner = settings?.ownerContext
              const viaOwner = typeof owner?.get === "function"
                ? (function () { try { return owner.get("configEditor") } catch { return undefined } })()
                : undefined
              resolve(viaOwner)
            })
          })
        : undefined
      const editor = own ?? fromSettings
      if (editor !== undefined && entry !== undefined) {
        await editor.edit(entry, (raw, inherited) => {
          const next = { ...(inherited ?? {}) }
          for (const [key, value] of Object.entries(raw ?? {})) {
            if (CONFIG_FIELDS.includes(key)) continue
            if (!Object.hasOwn(next, key)) next[key] = value
          }
          return next
        })
        return
      }
      // 0.1.5：用外来键重建 namespace 用户层（本插件独占该 namespace）。
      await new Promise((resolve) => {
        ctx.inject(["settings"], (sctx) => {
          const settings = sctx.settings
          if (typeof settings?.replace !== "function" || typeof settings?.register !== "function") {
            resolve()
            return
          }
          const keep = {}
          for (const [key, value] of Object.entries(config)) {
            if (!CONFIG_FIELDS.includes(key)) keep[key] = value
        }
        Promise.resolve(settings.replace(NS, keep)).catch(() => {}).then(resolve)
      })
    })
      return
    } catch (error) {
      if (attempt === attempts - 1) {
        ctx.logger?.warn?.("[dsh-webhook-notifier] entry config cleanup failed", error)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1) + Math.random() * 500))
    }
  }
}

// ── apply ───────────────────────────────────────────────────────
export function apply(ctx, config) {
  // 插件自有配置：唯一事实源（两条宿主线一致，见 SettingsStore 注释）。
  const store = new SettingsStore()

  // 迁移 + 种子规则，逐字段，优先级从高到低：
  //   1. 文件已持有且卡片写过（edited=true）→ 保留文件：运行期编辑永不被陈旧 profile 行回退；
  //   2. entry 持有【非默认】值 → 采用 entry：那是 0.1.7 上写的（设置页/profile 编辑），
  //      比 0.1.5 文档里的任何值都新；
  //   3. legacy settings 文档持有【非默认】值 → 采用它：平台拒绝导入名字不是 profile
  //      entry id 的 section（本插件的 0.1.5 section 叫 webhook-notifier，条目叫
  //      dsh-webhook-notifier），所以那些值只存在于那个文档里；
  //   4. 否则保留文件现值（新装profile的首播就是 schema 默认）。
  //
  // legacy 排在 entry 之下（0.1.7 的新配置赢）而排在首播默认之上（新装能恢复旧设置）。
  // 读文档也让种子摆脱平台导入的时序——导入走 loader 的 volatile 快路径，永远不重跑
  // apply，这里直接读文件。
  const seedSettings = (legacy) => {
    const seeded = {}
    for (const key of CONFIG_FIELDS) {
      const entryValue = readField(config, key)
      const legacyValue = legacy === undefined ? undefined : legacy[key]
      const holds = Object.hasOwn(store.user, key)
      if (!holds) {
        if (entryValue !== undefined && JSON.stringify(entryValue) !== JSON.stringify(SCHEMA_DEFAULTS[key])) seeded[key] = entryValue
        else if (legacyValue !== undefined && JSON.stringify(legacyValue) !== JSON.stringify(SCHEMA_DEFAULTS[key])) seeded[key] = legacyValue
        else if (entryValue !== undefined) seeded[key] = entryValue
        else if (legacyValue !== undefined) seeded[key] = legacyValue
        continue
      }
      if (store.edited) continue
      if (entryValue !== undefined && JSON.stringify(entryValue) !== JSON.stringify(SCHEMA_DEFAULTS[key])) {
        seeded[key] = entryValue
        continue
      }
      if (legacyValue !== undefined && JSON.stringify(legacyValue) !== JSON.stringify(SCHEMA_DEFAULTS[key])) {
        seeded[key] = legacyValue
      }
    }
    if (Object.keys(seeded).length === 0) return false
    store.patch(seeded)
    return true
  }

  // 首播（此刻 js-yaml 可能还没动态加载完，legacy 由下面的 loadLegacy().then 补上）
  if (seedSettings(readLegacySections(LEGACY_NAMESPACES))) {
    void cleanupEntryConfig(ctx, config)
  }

  /**
   * 读 legacy settings 文档里本插件的 section。
   *
   * js-yaml 是宿主自己的解析器（cordis-plugin-include 的依赖），装在宿主安装根，
   * 从插件模块路径解析不到；它声明在本包 dependencies 并装在 checkout 的
   * node_modules 里（junction 安装形态即用户运行时用的那份）。这里是动态导入：
   * 静态导入在包缺失时会让整个 entry 激活失败，而 legacy 层只是增益，不是必需。
   *
   * @param {readonly string[]} namespaces 0.1.5 宿主给本插件各 section 起的名字。
   * @returns {object | undefined} 这些 section 字段的并集；文档缺失/读不了/没有则 undefined。
   */
  function readLegacySections(namespaces) {
    if (yamlLoad === undefined) return undefined
    let path
    for (const name of ["settings.yaml", "settings.yaml.imported"]) {
      const candidate = join(dshHome(), name)
      if (existsSync(candidate)) { path = candidate; break }
    }
    if (path === undefined) return undefined
    let document
    try {
      document = yamlLoad(readFileSync(path, "utf8"))
    } catch {
      return undefined
    }
    if (document === null || typeof document !== "object") return undefined
    const merged = {}
    let found = false
    for (const ns of namespaces) {
      const section = document[ns]
      if (section === null || typeof section !== "object" || Array.isArray(section)) continue
      Object.assign(merged, section)
      found = true
    }
    return found ? merged : undefined
  }

  // 动态加载 js-yaml，就绪后按含 legacy 的规则重播一次种子（首播时它多半还没到）。
  void (async () => {
    try {
      const mod = await import("js-yaml")
      yamlLoad = mod.load ?? mod.default?.load
    } catch {
      return
    }
    if (seedSettings(readLegacySections(LEGACY_NAMESPACES))) {
      void cleanupEntryConfig(ctx, config)
    }
  })()

  // volatile 快路径不重跑 apply：0.1.5 settings.yaml 的导入对"全 volatile Config"
  // 的插件走 loader 的原地提交（引用更新、fiber 不重载），只在 apply 里播种永远
  // 观测不到那样的值（实测：导入晚于首次 apply 16 秒，文件停在导入前的默认值）。
  // 该事件正是在这一步发出（内置 dsh-llm-pi-ai 用同一机制），重新评估种子即可。
  ctx.on("loader/volatile-update", () => {
    if (seedSettings(readLegacySections(LEGACY_NAMESPACES))) {
      void cleanupEntryConfig(ctx, config)
    }
  })
  // 平台树的每次重组（导入每写一个 section 都发）刷新这个戳，waitForProfileQuiet
  // 靠它判断该动手清理了。
  ctx.on("app-boot/config-reload", () => { lastConfigReloadAt = Date.now() })

  ctx.inject(["settings"], (sctx) => {
    const settings = sctx.settings
    if (typeof settings?.configure === "function") {
      // 0.1.7：关闭宿主自动生成的表单页（本插件自带设置页），与持久化通路无关。
      sctx.effect(() => settings.configure({ auto: false }, ctx.fiber))
    }
    // 0.1.5 的 register 分支已移除：配置不再经宿主设置服务读写，两条线统一读
    // 自有文件；只读旧 settings.yaml 的用户会在首次启动时被迁移进来。

    const getConfig = () => readConfig(store, config)
    const want = (cfg, key) => cfg?.enabled && cfg.triggers?.[key]

    // ── Trigger: turn complete ──────────────────────────────────
    ctx.on("agent/turn-stopping", async (payload) => {
      try {
        const cfg = getConfig()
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
        const cfg = getConfig()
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
        const cfg = getConfig()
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
        const cfg = getConfig()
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
        const cfg = getConfig()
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
  // 路由注册走回调式注入 + ctx.effect 生命周期（与第一方插件一致）：
  // 0.1.7 上裸 ctx.get("webServer") 会因未注入抛错令 entry 激活失败，
  // 未包 effect 的裸 register 也无法在宿主重载时正确注销/重建。
  ctx.inject(["webServer"], (wsCtx) => {
    const ws = wsCtx.webServer
    if (!ws) return
    wsCtx.effect(() => {
      const dispose = ws.register({
        kind: "prefix",
        path: "/dsh-webhook-notifier",
        handler: (req, res) => {
          const url = new URL(req.url, "http://localhost")
          const path = url.pathname.replace(/\/+$/, "")

          // ── 设置面：本插件自有配置的读写 ──────────────────────
          // key 随 GET 响应下发（该响应已过 loopback 校验，与 probe 路由同模式），
          // POST 用 X-Webhook-Notifier-Settings-Key 头鉴权。返回三层文档：
          // value（有效值）/ base（schema 默认）/ user（自有文件内容）。
          if (path === "/dsh-webhook-notifier/settings") {
            if (!trustedRequest(req)) {
              res.writeHead(403, { "Content-Type": "application/json" })
              res.end(JSON.stringify({ error: "request-not-trusted" }))
              return
            }
            const settingsKey = controlKey()
            const view = () => {
              const cfg = readConfig(store, config)
              const value = {}
              const base = {}
              for (const key of CONFIG_FIELDS) {
                value[key] = cfg[key]
                base[key] = SCHEMA_DEFAULTS[key]
              }
              return { key: settingsKey, value, base, user: store.values() }
            }
            if (req.method === "GET") {
              res.writeHead(200, { "Content-Type": "application/json" })
              res.end(JSON.stringify(view()))
              return
            }
            if (req.method !== "POST") {
              res.writeHead(405, { "Content-Type": "application/json", Allow: "GET, POST, OPTIONS" })
              res.end(JSON.stringify({ error: "method not allowed" }))
              return
            }
            if (req.headers["x-webhook-notifier-settings-key"] !== settingsKey) {
              res.writeHead(403, { "Content-Type": "application/json" })
              res.end(JSON.stringify({ error: "invalid-key" }))
              return
            }
            let body = ""
            req.on("data", (chunk) => {
              body += chunk
              if (body.length > 1e6) req.destroy()
            })
            req.on("end", () => {
              let patch
              try {
                patch = JSON.parse(body || "{}")
              } catch {
                res.writeHead(400, { "Content-Type": "application/json" })
                res.end(JSON.stringify({ error: "invalid json" }))
                return
              }
              if (patch === null || typeof patch !== "object" || Array.isArray(patch)) {
                res.writeHead(400, { "Content-Type": "application/json" })
                res.end(JSON.stringify({ error: "invalid patch" }))
                return
              }
              const invalid = validateSettingsPatch(patch)
              if (invalid !== undefined) {
                res.writeHead(400, { "Content-Type": "application/json" })
                res.end(JSON.stringify({ error: invalid }))
                return
              }
              // 卡片发起：此后文件即用户实编辑的权威。
              store.patch(patch, true)
              res.writeHead(200, { "Content-Type": "application/json" })
              res.end(JSON.stringify(view()))
            })
            return
          }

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

        // 显式 405 + Allow：把"方法写错"和"路由不存在"区分开
        res.setHeader("Allow", allowedMethods(path))
        res.statusCode = 405
        res.end("Method not allowed")
        return
      }
      })
      return dispose
    }, "dsh-webhook-notifier: logs/test routes")
  })
}

/** 每个 path 允许的方法，用于 405 响应的 Allow 头。 */
function allowedMethods(path) {
  if (path === "/dsh-webhook-notifier/logs") return "GET, OPTIONS"
  if (path === "/dsh-webhook-notifier/test") return "POST, OPTIONS"
  return "GET, POST, OPTIONS"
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