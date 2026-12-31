TokenSolve finds unsolved math problems, sends AI agents after them in T3 Code, and keeps only results that two independent checks accept: Lean verifies the proof, and a fresh Referee agrees it answers the question.

## Download
- **Windows 10/11 (64-bit):** `TokenSolve-Setup-0.1.2.exe`
- **Mac (Apple Silicon, M1 or newer):** `TokenSolve-0.1.2-mac-apple-silicon.dmg`

## Install
### Windows
1. Run `TokenSolve-Setup-0.1.2.exe`. It installs for your user only (no admin password) and opens TokenSolve when it finishes.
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

The optional helpers below are only used when they are installed; TokenSolve shows each option only when it detects its helper.

## What's new in 0.1.2
- **Report progress to ProjectOS:** tick **Report progress to ProjectOS** in the Start form and every agent reports to a ProjectOS box through `hos`: TokenSolve makes the box with `hos add`, adds a `hos update … --pct` / `hos done` paragraph to each role's prompt, and marks the box done when a proof is solved. The checkbox appears only when `hos` is set up and the ProjectOS server answers. ProjectOS shows the box's latest report and an estimate bar.
- **LynxPace ETAs on the running tile:** while LynxPace is watching the agents on this computer, each running dive shows its live time-left estimate (for example “~14 min left (11 min–19 min)”) and when all running dives will be done. If `lynxpace` is on PATH but its feed isn't answering, TokenSolve asks once whether to start it. LynxPace is read-only here.
- **Workers on flexrouter:** pick a flexrouter bucket (such as `fast`) in the Start form and the low-priority roles — translator, writer, scouts, readers, guessers, fields — run on that bucket through T3 Code and flexrouter's free-tier pool. Lead, Oracle, Referee and Rechecker stay on your strongest plans. Needs flexrouter running (`flexrouter serve`) and its T3 provider installed (`flexrouter acp --install`, new in flexrouter). The dropdown appears only when both are detected.
- **Borrow quota from TokenShare:** when someone in your TokenShare squad or a friend shares quota with you (or with everyone) and you accept it, their entry appears under **Borrow quota from TokenShare**. Picking one runs every agent of that dive or hunt on the lender's plan through T3 Code.
- **Keep awake with coma:** tick **Keep awake with coma** and TokenSolve runs `coma on && coma` so a closed lid on battery keeps the dive going. The running tile shows the laptop's battery level and coma's state (for example “Battery 62% · coma Auto is on”).

## What's in this release
- **Find and price problems:** a Scout finds open problems, and separate guessers estimate the odds, so you can compare a partial step against a full solve before spending anything.
- **Disprove papers:** sweep papers for claims that might be false, or get a shortlist to dig into.
- **Claude, Gemini and DeepSeek:** pick models yourself, let Auto choose by budget, or use a ready-made set. Budgets are counted in tokens across all three.
- **Two yeses before credit:** Lean accepts the proof and a fresh Referee confirms it answers the problem. A Write-up and credit sheet are prepared for you to publish yourself, and they always state that AI did the math.
- **You decide what's public:** results are saved on your machine and only become public when you publish them yourself.

## Known limits
- Neither installer is signed with a paid certificate, so both systems show a one-time warning (steps above).
- Mac builds are for Apple Silicon only; Intel Macs aren't supported.
- The optional helpers are not bundled. ProjectOS reporting needs `hos` set up against a running ProjectOS server; LynxPace ETAs need a running LynxPace feed on its default port; flexrouter workers need the local flexrouter service plus its T3 ACP provider; TokenShare borrowing needs a share you have accepted; coma keep-awake needs the `coma` command. Each option stays hidden until its helper is detected.
- The flexrouter ACP agent is brand new in flexrouter and was verified live against T3 Code with real free-tier models; expect the occasional slow or busy free provider inside a bucket — flexrouter fails over to the next model automatically.
