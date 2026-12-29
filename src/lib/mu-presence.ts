// Ephemeral presence for the single website server process. Never counts characters,
// companion roles or rooms as extra people; restarts rebuild from heartbeats.
export class MuPresence {
  private people = new Map<string, number>()
  private cleanupAt = 0
  readonly ttl = 5 * 60_000
  touch(identity: string, now = Date.now()) {
    if (now >= this.cleanupAt) {
      for (const [key, seen] of this.people) if (now - seen >= this.ttl) this.people.delete(key)
      this.cleanupAt = now + 30_000
    }
    if (!this.people.has(identity) && this.people.size >= 8192) this.people.delete(this.people.keys().next().value!)
    this.people.set(identity, now)
    return this.people.size
  }
}
