// Follow prompts for X (the main channel) and Bluesky: a button in the sidebar, an icon in the mobile bar, and a card at
// the end of each page that can be dismissed (it comes back after 30 days). The X link is FPL's follow intent, so a
// signed-in visitor follows in one click.
import { useStored } from "./data";

export const X_HANDLE = "quantitativeFPL";
export const X_FOLLOW = `https://x.com/intent/follow?screen_name=${X_HANDLE}`;
export const X_PROFILE = `https://x.com/${X_HANDLE}`;
export const BSKY = "https://bsky.app/profile/quantfpl.com";
const PITCH = "Fixture ratings, captain picks and how the model did, every gameweek.";

export const XLogo = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.15em" }}>
    <path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const BskyLogo = ({ size = 13 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 600 530" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-0.1em" }}>
    <path fill="currentColor" d="M135.7 44.3C202.5 94.5 274.3 196.2 300 249.6c25.7-53.4 97.5-155.1 164.3-205.3C512.6 8.1 590.7-19.9 590.7 69.1c0 17.8-10.2 149.3-16.2 170.7-20.8 74.2-96.5 93.1-163.8 81.7 117.7 20 147.6 86.3 83 152.6-122.8 126-176.5-31.6-190.3-72-2.5-7.4-3.7-10.9-3.7-7.9 0-3-1.2.5-3.7 7.9-13.8 40.4-67.5 198-190.3 72-64.6-66.3-34.7-132.6 83-152.6-67.3 11.4-143-7.5-163.8-81.7C19.3 218.4 9.1 86.9 9.1 69.1 9.1-19.9 87.2 8.1 135.7 44.3z" />
  </svg>
);

/** Sidebar: a full-width follow button with one line on what followers get, Bluesky beside it. */
export function FollowSide() {
  return (
    <div className="follow-side">
      <a className="btn primary follow-btn" href={X_FOLLOW} target="_blank" rel="me noopener"><XLogo /> Follow on X</a>
      <div className="follow-sub">@{X_HANDLE}: {PITCH.charAt(0).toLowerCase() + PITCH.slice(1)} Also on <a href={BSKY} target="_blank" rel="me noopener"><BskyLogo /> Bluesky</a>.</div>
    </div>
  );
}

/** Mobile bar: the X follow link as an icon, always in reach. */
export const FollowIcon = () => (
  <a className="btn small follow-icon" href={X_FOLLOW} target="_blank" rel="me noopener" aria-label={`Follow @${X_HANDLE} on X`} title={`Follow @${X_HANDLE} on X`}><XLogo /> Follow</a>
);

const MONTH = 30 * 24 * 3600 * 1000;

/** End of each page: a short card, dismissible for 30 days. */
export function FollowCard() {
  const [dismissed, setDismissed] = useStored<number>("follow:dismissed", 0);
  if (Date.now() - dismissed < MONTH) return null;
  return (
    <aside className="follow-card" aria-label="Follow Quantitative FPL">
      <div>
        <div className="follow-title">Get each gameweek's forecast in your feed</div>
        <div className="muted">{PITCH}</div>
      </div>
      <div className="follow-actions">
        <a className="btn primary" href={X_FOLLOW} target="_blank" rel="me noopener"><XLogo /> Follow on X</a>
        <a className="btn" href={BSKY} target="_blank" rel="me noopener"><BskyLogo /> Bluesky</a>
        <button className="follow-x" onClick={() => setDismissed(Date.now())} aria-label="Hide for 30 days" title="Hide for 30 days">×</button>
      </div>
    </aside>
  );
}
