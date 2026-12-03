import type { CommandPayload, CommandResult, DomainEvent, GameEngine, GameCommand, WorldState } from '../../game/contracts'
export type Intent = CommandPayload
export interface DispatchOptions {
  /**
   * Surface the engine's `invalid-target` rejection. Plain map clicks stay
   * silent by default (an unreachable move target is not an error), while an
   * explicit spell/menu action opts in so messages such as
   * "Not enough Holy Tome charge" reach the player exactly as the engine
   * produced them.
   */
  readonly reportInvalidTarget?: boolean
  /**
   * Engine error codes the caller consumes itself (no toast). The quickslot
   * row uses this for `targeting-required`: the click result becomes a target
   * mode instead of an error message.
   */
  readonly handledErrorCodes?: readonly import('../../game/contracts').GameError['code'][]
}
/** Browser-only coordination. Static presentation completes immediately, exactly as headless. */
export class GameSession {
  private engine: GameEngine | null = null
  private epoch = 0
  private sequence = 0
  private draining = false
  readonly history: { input: unknown; ok: boolean; revision: number }[] = []
  readonly events: DomainEvent[] = []
  constructor(private publish: (state: WorldState) => void, private fail: (message: string) => void) {}
  attach(engine: GameEngine) {
    this.epoch++; this.engine = engine; this.history.length = 0; this.events.length = 0
    const saved = typeof engine.save === 'function' ? engine.save() : null
    if (saved?.ok) {
      for (const id of saved.save.payload.acceptedCommandIds) {
        const match = /^web-(\d+)-(\d+)$/.exec(id)
        if (match) this.sequence = Math.max(this.sequence, Number(match[2]))
      }
    }
    this.publish(engine.snapshot()); this.drain()
  }
  snapshot() { return this.engine?.snapshot() ?? null }
  save() { if (!this.engine) throw new Error('尚未开始冒险'); return this.engine.save() }
  dispatch(intent: Intent, options: DispatchOptions = {}): CommandResult | null {
    const engine = this.engine
    if (!engine || this.draining || engine.snapshot().phase.kind === 'awaiting-presentation') return null
    const command: GameCommand = { ...intent, id: `web-${this.epoch}-${++this.sequence}`, expectedRevision: engine.snapshot().revision }
    try {
      const result = engine.dispatch(command)
      this.accept(result, command, options)
      this.drain()
      return result
    } catch (error) { this.fail(String(error)); return null }
  }
  private accept(result: CommandResult, input: unknown, options: DispatchOptions = {}) {
    this.history.push({ input, ok: result.ok, revision: result.state.revision })
    if (result.ok) { for (const event of result.events) if (!this.events.some(e => e.id === event.id)) this.events.push(event) }
    else if (!(options.handledErrorCodes ?? []).includes(result.error.code)
      && (options.reportInvalidTarget === true || result.error.code !== 'invalid-target')) this.fail(`${result.error.code}：${result.error.message}`)
    this.publish(result.state)
  }
  private drain() {
    if (!this.engine || this.draining) return
    this.draining = true
    try {
      const seen = new Set<string>()
      for (let guard = 0; guard < 1000; guard++) {
        const phase = this.engine.snapshot().phase
        if (phase.kind !== 'awaiting-presentation') return
        const ticket = phase.ticket
        if (seen.has(ticket.token) || ticket.eventIds.some(id => !this.events.some(e => e.id === id))) {
          this.fail('呈现协议错误：重复屏障或缺少事件。请导出问题报告。'); return
        }
        seen.add(ticket.token)
        const result = this.engine.acknowledge(ticket.token)
        this.accept(result, { kind: 'acknowledge', token: ticket.token })
        if (!result.ok) return
      }
      this.fail('呈现屏障超过安全上限，请导出问题报告。')
    } finally { this.draining = false }
  }
}
