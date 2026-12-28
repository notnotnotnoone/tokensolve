// Clicks through the demo in a hidden window and saves screenshots to the folder given.
import { _electron } from "playwright-core";
import electron from "electron";
import { join } from "node:path";

const out = process.argv[2];
const env = { ...process.env, MATH_HARNESS_HIDDEN: "1" };
delete env.ELECTRON_RUN_AS_NODE;
const app = await _electron.launch({ executablePath: electron, args: [".", "--fake"], env });
const page = await app.firstWindow();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
const wait = (text, timeout = 40_000) => page.getByText(text).first().waitFor({ timeout });
async function launch(name, budget = 60) {
  await page.click("text=New problem");
  await page.fill("#name", name);
  await page.fill("#ask", "Prove that the first n odd numbers add up to n squared.");
  await page.locator("#budget").fill(String(budget));
  await page.click(".launch");
}
await wait("New problem");
await shot("empty");
await launch("Odd sums");
await wait("pieces of the proof checked by Lean");
await shot("running");
await wait("Lean accepted the proof, and the Referee agreed.");
await shot("solved");
await launch("Big wall");
await wait("Worth another look");
await shot("wall");
await launch("False claim");
await wait("It fails for n = 2.");
await launch("Known result");
await wait("Proved by Wiles");
await launch("Slow one", 38);
await wait("The budget ran out.");
await shot("parked");
await page.click(".fund button:has-text('2M')");
await page.click("text=Fund 2M");
await page.click(".go:has-text('Stop')");
await wait("Stopping after this shift");
await wait("You stopped it.");
await page.click("text=Bury");
await page.locator(".outcome:has-text('Out of time')").waitFor();
await launch("Will ask");
await wait("Waiting for you");
await shot("needs");
await page.click("text=Try again");
await wait("Waiting for you");
await page.click("text=Bury");
for (const [label, count] of [["Solved", 1], ["Dead ends", 5], ["All", 6]]) {
  await page.click(`.history button:has-text("${label}")`);
  const got = await page.locator(".history .ledger-row").count();
  console.log(got === count ? "PASS" : "FAIL", label, got);
}
await page.click('.history .cover:has-text("Odd sums")');
await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 900));
await page.waitForTimeout(500);
await shot("light");
console.log("sideways scroll", await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), "errors", errors);
await app.close();
