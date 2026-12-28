export const LOGIN_FAILURES_PER_MINUTE = 10;

const MINUTE_MS = 60_000;

// Failed logins of each client address in the current minute.
export class LoginLimit {
  private readonly failures = new Map<string, number>();
  private minute = 0;

  // Counts a login as failed before it is checked, so logins sent at the same time cannot pass
  // the limit. False: over the limit. passed() takes the count back.
  begin(address: string): boolean {
    const minute = Math.floor(Date.now() / MINUTE_MS);
    if (minute !== this.minute) {
      this.minute = minute;
      this.failures.clear();
    }
    const count = this.failures.get(address) ?? 0;
    if (count >= LOGIN_FAILURES_PER_MINUTE) {
      return false;
    }
    this.failures.set(address, count + 1);
    return true;
  }

  passed(address: string): void {
    const count = this.failures.get(address) ?? 0;
    if (count > 1) {
      this.failures.set(address, count - 1);
    } else {
      this.failures.delete(address);
    }
  }
}
