// Links to the site's X and Bluesky accounts: two small icons at the foot of the sidebar.
export const X_HANDLE = "quantitativeFPL";
export const X_PROFILE = `https://x.com/${X_HANDLE}`;
export const BSKY = "https://bsky.app/profile/quantfpl.com";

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

export const Social = () => (
  <div className="social">
    <a href={X_PROFILE} target="_blank" rel="me noopener" aria-label="QuantFPL on X" title="QuantFPL on X"><XLogo /></a>
    <a href={BSKY} target="_blank" rel="me noopener" aria-label="QuantFPL on Bluesky" title="QuantFPL on Bluesky"><BskyLogo size={15} /></a>
  </div>
);
