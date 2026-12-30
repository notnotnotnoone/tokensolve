TokenSolve finds unsolved math problems, sends AI agents after them in T3 Code, and keeps only results that two independent checks accept: Lean verifies the proof, and a fresh Referee agrees it answers the question.

## Download
- **Windows 10/11 (64-bit):** `TokenSolve-Setup-0.1.1.exe`
- **Mac (Apple Silicon, M1 or newer):** `TokenSolve-0.1.1-mac-apple-silicon.dmg`

## Install
### Windows
1. Run `TokenSolve-Setup-0.1.1.exe`. It installs for your user only (no admin password) and opens TokenSolve when it finishes.
2. If Windows says **"Windows protected your PC"**, click **More info → Run anyway**. The installer isn't signed with a paid certificate yet.

### Mac
1. Open the `.dmg` and drag **TokenSolve** into **Applications**.
2. Open TokenSolve from Applications. The app isn't notarized by Apple yet, so macOS blocks the first launch: open **System Settings → Privacy & Security**, scroll down, click **Open Anyway**, and confirm.
3. On older macOS versions you can instead right-click TokenSolve in Applications and choose **Open**. Or run `xattr -cr /Applications/TokenSolve.app` in Terminal once.

## Before you start
TokenSolve uses tools you already have; it doesn't bundle them.
- **T3 Code** open — agents work in T3 Code threads.
- **GitHub CLI** signed in — run `gh auth login`.
- **Node.js** installed.
- A private GitHub repo for Lean proof checks, set up as described in [lean/README.md](https://github.com/notnotnotnoone/tokensolve/blob/main/lean/README.md).

## What's in this release
- **Find and price problems:** a Scout finds open problems, and separate guessers estimate the odds, so you can compare a partial step against a full solve before spending anything.
- **Disprove papers:** sweep papers for claims that might be false, or get a shortlist to dig into.
- **Claude, Gemini and DeepSeek:** pick models yourself, let Auto choose by budget, or use a ready-made set. Budgets are counted in tokens across all three.
- **Two yeses before credit:** Lean accepts the proof and a fresh Referee confirms it answers the problem. A Write-up and credit sheet are prepared for you to publish yourself, and they always state that AI did the math.
- **You decide what's public:** results are saved on your machine and only become public when you publish them yourself.

## Known limits
- This is the first public build. No real agent run has been completed through a packaged release yet, and the Mac build is verified by the automated demo run on GitHub's macOS runner.
- Neither app is signed with a paid certificate, so both systems show a one-time warning (steps above).
- Mac builds are for Apple Silicon only; Intel Macs aren't supported.
