const REPO = "https://github.com/airdropgodx24/label-forge";

/** Open source, where the code is, and what it was built for. */
export function Footer() {
  return (
    <footer className="app-footer">
      <span>
        Open source,{" "}
        <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
          MIT licence
        </a>
      </span>
      <a href={REPO} target="_blank" rel="noopener noreferrer">
        GitHub
      </a>
      <span>Built with Kiro for Kiroween 2026</span>
    </footer>
  );
}
