// Clicks through the demo in a hidden window and saves screenshots to the folder given.
import { _electron } from "playwright-core";
import electron from "electron";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const env = { ...process.env, MATH_HARNESS_HIDDEN: "1" };
delete env.ELECTRON_RUN_AS_NODE;
// MATH_HARNESS_PACKAGED clicks through the app scripts/package.mjs made instead.
const packaged = process.platform === "darwin" ? "release/Math Harness-darwin-arm64/Math Harness.app/Contents/MacOS/Math Harness" : "release/Math Harness-win32-x64/Math Harness.exe";
const app = await _electron.launch(env.MATH_HARNESS_PACKAGED ? { executablePath: resolve(packaged), args: ["--fake"], env } : { executablePath: electron, args: [".", "--fake"], env });
const page = await app.firstWindow();
page.setDefaultTimeout(45_000);
// Links and folders are noted here instead of really opening.
await app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = async (url) => void globalThis.opened.push(url);
  shell.openPath = async (path) => (globalThis.opened.push(path), "");
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const wait = (text) => page.getByText(text).first().waitFor();
const button = (name, exact = false) => page.getByRole("button", { name, exact });
let failed = 0;
const check = (what, ok) => {
  if (!ok) failed++;
  console.log(ok ? "PASS" : "FAIL", what);
};

// Saving goes to the app and back, which a slow machine hasn't finished the instant after a click.
const appears = (what) => what.waitFor({ timeout: 10_000 }).then(() => true, () => false);

// Find problems
await wait("What should it look for?");
await shot("1-first-run");
await page.locator("#aim").fill("4");
check("the slider says what it looks for", (await page.locator("#aim-about").innerText()).startsWith("Results mathematicians"));
check("each plan shows what it has left", await page.getByText("Up to $24").isVisible());
await button("Change plans or fix a figure").click();
const editor = page.getByRole("dialog", { name: "Your plans" });
await editor.getByLabel("Add another plan").selectOption("ChatGPT Plus");
check("an added plan shows up", await appears(editor.getByRole("button", { name: "Remove ChatGPT Plus" })));
await editor.getByLabel("Which plan").selectOption("Claude Pro");
await editor.getByLabel(/Real use it buys/).fill("434");
await editor.getByRole("button", { name: "Save my figure" }).click();
check("your own figure is kept", await appears(editor.getByRole("button", { name: "Undo Claude Pro" })));
await editor.getByLabel("First day").fill("2020-01-01");
await editor.getByLabel("Last day").fill("2099-01-01");
await editor.getByRole("button", { name: "Add offer" }).click();
check("an offer can be added", await appears(editor.getByRole("button", { name: "Remove the Anthropic offer" })));
check("sharing starts off", !(await editor.getByRole("checkbox", { name: /Share what/ }).isChecked()));
await shot("1c-your-plans");
await editor.getByRole("button", { name: "Undo Claude Pro" }).click();
await editor.getByRole("button", { name: "Remove the Anthropic offer" }).click();
await page.keyboard.press("Escape");
check("closing it leaves the form", await button("Change plans or fix a figure").isVisible());
await page.locator("#aim").fill("1");
await page.fill("#ask", "Graph theory");
check("a search takes a share too", await page.getByText("Share of Claude").isVisible());
await button("Start with 20% of Claude").click();
await wait("Looking for problems");
await shot("2-looking");
await wait("6 worth trying");
check("the solved one is left out", (await page.getByText("Left out: Old question").count()) === 1);
const first = await page.locator(".proposal strong").first().innerText();
await button("Least tried").click();
check("sorting moves cards", (await page.locator(".proposal strong").first().innerText()) !== first);
await button("Best odds").click();
const at8 = await page.locator(".proposal .num").first().innerText();
await page.locator("#budget").fill("100");
check("shares replace tokens", await page.getByText("Share of Claude").isVisible());
check("more budget raises the odds", parseInt(await page.locator(".proposal .num").first().innerText()) > parseInt(at8));
await page.locator("#budget").fill("40");
for (const name of ["Grid coloring", "Perfect pairs", "Closed tours"]) await page.locator(".proposal", { hasText: name }).click();
await shot("3-proposals");
await button(/^Launch 3 for/).click();

// Watch, look inside, finish
await wait("cases checked, none break the rule");
await shot("4-running");
check("Stop is in plain sight", await page.locator(".live").evaluate((tile) => {
  const [box, stop] = [tile, [...tile.querySelectorAll(".go")].at(-1)].map((e) => e.getBoundingClientRect());
  return stop.left >= box.left && stop.right <= box.right && stop.width > 80;
}));
check("several running at once", (await page.locator(".who-select option, .who button").count()) >= 2);
await button("Details", true).click();
await wait("Where it's from");
await button("Back", true).click();
await page.locator(".history .cover", { hasText: "Grid coloring" }).waitFor();
await page.locator(".history .cover", { hasText: "Perfect pairs" }).waitFor();
await page.locator(".history .cover", { hasText: "Closed tours" }).waitFor();
check("launched cards leave the board", (await page.locator(".proposal").count()) === 3);

// Credit
await button("Settings", true).click();
await page.fill("#your-name", "Sam Example");
await button("Strongest", true).click();
await shot("5-settings");
const leadModel = page.getByLabel("Works on the proof: model");
check("models come from Claude, Gemini and DeepSeek", (await leadModel.locator("optgroup").count()) === 3);
await leadModel.selectOption("opencode|opencode-go/deepseek-v4.1-flash");
check("a picked model shows its stats", await page.getByText(/Research 66/).first().isVisible());
await page.getByText("Compare every model").click();
check("every model is listed with its stats", await page.getByRole("cell", { name: "Gemini Hydrogen" }).isVisible());
await page.getByRole("cell", { name: "Gemini Hydrogen" }).scrollIntoViewIfNeeded();
await shot("5-models");
check("effort choices follow the model", JSON.stringify(await page.getByLabel("Works on the proof: effort").locator("option").allInnerTexts()) === JSON.stringify(["Low", "High", "Max"]));
await button("Strongest", true).click();
await page.getByLabel("Reads papers: effort").selectOption("low");
check("changing a job makes the set your own", (await button("My own", true).getAttribute("aria-pressed")) === "true");
check("the rest of the set is kept", (await page.getByLabel("Works on the proof: model").inputValue()) === "claudeAgent|claude-fable-5-2");
await shot("5-settings-own");
await button("Save", true).click();
await page.locator(".history .cover", { hasText: "Grid coloring" }).click();
await wait("Lean accepted the proof, and the Referee agreed.");
check("a partial step says so", (await page.getByText(/^Partial step: /).count()) > 0);
await shot("6-solved");
await button("Write it up").click();
await button("Get credit for it").click();
await wait("1. Put it on your GitHub");
check("the message says AI did it, and has your name", /AI agents found and wrote this proof[\s\S]*Sam Example/.test(await page.locator(".message-box").innerText()));
await button("Look at the files first").click();
await button("Publish", true).click();
await button("Yes, make it public").click();
await wait("It's public now.");
await shot("7-credit");
await button("Open example.com").click();
await page.keyboard.press("Escape");
const opened = await app.evaluate(() => globalThis.opened);
check("files and the page both open", opened.length === 2 && opened[0].endsWith("package") && opened[1] === "https://example.com/open-problem");
await button("Your wins").click();
await wait("How good are the odds?");
await shot("8-wins");
await button("Done", true).click();
await button("Back", true).click();

// Papers
await button("New hunt").click();
await button("Disprove papers").click();
await button("20", true).click();
await button("Up to 1").click();
await shot("9-new-hunt");
await button("Start with 20% of Claude").click();
await page.locator(".paper.now").first().waitFor();
await shot("10-sweep");
await page.locator(".suspect", { hasText: "Misread" }).locator(".cover").click();
await wait("The paper says n is at least 5");
await wait("19 of 20 read");
await page.locator(".suspect", { hasText: "Convex hull bound" }).getByRole("button", { name: /Running|Solved/ }).waitFor();
check("the sweep digs in by itself", true);
check("a misread paper can't be launched", await page.locator(".suspect", { hasText: "Equal distances" }).getByRole("button", { name: "Dig in" }).isDisabled());
await shot("11-suspects");

// Your own problems
async function own(name, budget = "60") {
  await button("New hunt").click();
  await button("I have one").click();
  await page.fill("#name", name);
  await page.fill("#ask", "Prove that the first n odd numbers add up to n squared.");
  await page.locator("#search-budget").fill(budget);
  await page.locator("dialog button[type=submit]").click();
}
await own("Slow one", "1");
await wait("Your share of Claude Pro is used up.");
await shot("12-parked");
await page.click(".fund button:has-text('20%')");
await button("Add 20%").click();
await button("Stop", true).click();
await wait("You stopped it.");
await button("Bury", true).click();
await page.locator(".outcome", { hasText: "Out of time" }).waitFor();
await own("Will ask");
await wait("The agent finished twice");
await button("Try again").click();
await button("Try again").waitFor({ state: "detached" });
await button("Try again").waitFor();
await button("Bury", true).click();
await own("Known result");
await wait("Proved by Wiles");

// Closing a hunt, then the light look in a small window
await page.locator(".hunts button", { hasText: "Graph theory" }).click();
await button("More for this hunt").click();
await shot("13-menu");
await button("Close this hunt").click();
await page.locator(".hunts button", { hasText: "Graph theory" }).waitFor({ state: "detached" });
await button("Solved", true).first().click();
check("History can show only wins", (await page.locator(".history .ledger-row").count()) >= 1);
await button("All", true).click();
await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 900));
await page.waitForTimeout(500);
await shot("14-light");
check("no sideways scroll", (await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
check(`no errors ${errors.join(" | ")}`, !errors.length);
await app.close();
process.exitCode = failed ? 1 : 0;
