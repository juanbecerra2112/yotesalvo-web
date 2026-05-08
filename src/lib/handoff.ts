// This object will temporarily hold the data during page navigation.
// It's a simple, in-memory solution to avoid localStorage quota issues.
interface HandoffState {
  screenshotDataUrl: string | null;
  emailText: string | null;
}

export const handoffState: HandoffState = {
  screenshotDataUrl: null,
  emailText: null,
};
