// One function per captured clip. Each writes public/captures/<name>.mp4 + <name>.json.
// If the UI changes, fix the selectors here and re-run only that clip:
//   npm run capture -- checklist
// Marks (rec.mark) are read by the Remotion scenes, so callouts follow the new timing.
import { readFileSync } from "node:fs";
import {
  PROJECT, APP, clickOn, drag, glide, holdKey, hover, newContext, record, sleep, typeSlow, waitForScan,
} from "./lib.mjs";

const NAMEPLATE = new URL("../../data/demo/customer-uploads/boiler-nameplate.jpg", import.meta.url).pathname;

/** The card of one room in the rooms list (exact name, "Basement" also appears in the stairwell's subtitle). */
const roomCard = (page, name) => page.locator("button.room-card", { has: page.locator(".room-meta b", { hasText: new RegExp(`^${name}$`) }) });

async function openProject(browser, view = "rooms", opts) {
  const ctx = await newContext(browser, opts);
  const page = await ctx.newPage();
  await page.goto(`${APP}${PROJECT}?view=${view}`, { waitUntil: "networkidle", timeout: 120_000 });
  // A fresh demo state: no corrections from earlier runs.
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k !== "plenum:profile-name") localStorage.removeItem(k); });
  await page.reload({ waitUntil: "networkidle" });
  await page.mouse.move(800, 860);
  return { ctx, page };
}

export const scenes = {
  /** Technical room: look around in 3D, walk, then "Show result" places the heat pump. */
  async "room-3d"(browser) {
    const { ctx, page } = await openProject(browser, "rooms");
    await waitForScan(page, 3000);
    const canvas = page.locator("canvas.scan-live");
    await record(page, "room-3d", async (rec) => {
      await sleep(400);
      rec.mark("look");
      await drag(page, canvas, -360, 30, 1900, [0.55, 0.55]);
      await holdKey(page, "w", 1100);
      await drag(page, canvas, 520, -20, 2200, [0.35, 0.55]);
      await sleep(300);
      rec.mark("toggle");
      await clickOn(page, page.locator("label.result-switch"), { ms: 800 });
      rec.mark("result");
      await sleep(2600);
      await drag(page, canvas, 70, 0, 1600, [0.45, 0.6]);
      await sleep(400);
      rec.mark("quote");
      await hover(page, page.locator(".result-quote"), 900);
      await sleep(2000);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** The other rooms: stairwell in 3D, basement photos with markers, garden annotations. */
  async "rooms-tour"(browser) {
    const { ctx, page } = await openProject(browser, "rooms");
    await waitForScan(page, 500);
    // Warm the browser cache with the stairwell scan, then go back.
    await roomCard(page, "Stairwell").click();
    await waitForScan(page, 1500);
    await roomCard(page, "Technical room").click();
    await waitForScan(page, 1500);
    await record(page, "rooms-tour", async (rec) => {
      rec.mark("start");
      await clickOn(page, roomCard(page, "Stairwell"));
      rec.mark("stairs-click");
      await waitForScan(page, 300);
      rec.mark("stairs");
      const canvas = page.locator("canvas.scan-live");
      await drag(page, canvas, -260, 60, 1700, [0.6, 0.5]);
      await drag(page, canvas, 120, 40, 1100, [0.4, 0.5]);
      rec.mark("basement-click");
      await clickOn(page, roomCard(page, "Basement"));
      rec.mark("basement");
      await sleep(500);
      await hover(page, page.locator(".marker").first(), 800);
      await sleep(1600);
      rec.mark("garden-click");
      await clickOn(page, roomCard(page, "Garden"));
      rec.mark("garden");
      await sleep(500);
      await hover(page, page.locator(".marker").nth(1), 900);
      await sleep(1800);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** Basement glasses clip with the live transcript; the homeowner's claim about the cabinet. */
  async recording(browser) {
    const { ctx, page } = await openProject(browser, "recording");
    await page.locator(".clip-tabs button", { hasText: "Basement" }).click();
    await sleep(1500);
    await record(page, "recording", async (rec) => {
      await sleep(300);
      rec.mark("start");
      // Jump to the homeowner's line at 0:06 ("an electrician redid it").
      const line = page.locator(".line", { hasText: "electrician redid it" });
      await clickOn(page, line.locator("button.time"), { ms: 900 });
      rec.mark("play"); // the clip plays from 6.3 s here
      await sleep(600);
      await glide(page, 1180, 640, 900);
      await sleep(7200);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** Checklist: what got filled, then the conflict flag with its evidence. */
  async checklist(browser) {
    const { ctx, page } = await openProject(browser, "checklist");
    await sleep(1200);
    await record(page, "checklist", async (rec) => {
      await sleep(300);
      rec.mark("start");
      await clickOn(page, page.locator(".cl-filters button", { hasText: "Done" }), { ms: 800 });
      rec.mark("done");
      await sleep(500);
      await page.mouse.wheel(0, 500);
      await sleep(1100);
      await page.mouse.wheel(0, 500);
      await sleep(900);
      await clickOn(page, page.locator(".cl-filters button", { hasText: "Needs attention" }), { ms: 800 });
      await page.evaluate(() => scrollTo({ top: 0 }));
      rec.mark("attention");
      await sleep(900);
      const flag = page.locator("button.flag-row.critical").first();
      await hover(page, flag, 900);
      rec.mark("flag");
      await sleep(1200);
      await clickOn(page, flag, { ms: 300 });
      rec.mark("sheet");
      await sleep(3800);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** Proposal drafted from the checklist. */
  async proposal(browser) {
    const { ctx, page } = await openProject(browser, "proposal");
    await sleep(1200);
    await record(page, "proposal", async (rec) => {
      await sleep(300);
      rec.mark("start");
      await hover(page, page.locator("text=Meter cabinet replacement").first(), 1100);
      await sleep(1300);
      rec.mark("total");
      await hover(page, page.locator("button", { hasText: "Review proposal" }), 1000);
      await sleep(1800);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** Share dialog: the customer link the consultant promised during the visit. */
  async share(browser) {
    const { ctx, page } = await openProject(browser, "rooms");
    await waitForScan(page, 800);
    await page.locator("label.result-switch").click();
    await sleep(2500);
    await record(page, "share", async (rec) => {
      await sleep(300);
      rec.mark("start");
      await clickOn(page, page.locator(".project-head button", { hasText: "Share" }), { ms: 900 });
      rec.mark("dialog");
      await sleep(1400);
      await clickOn(page, page.locator(".share-link button"), { ms: 900 });
      rec.mark("copied");
      await sleep(1500);
      rec.mark("end");
    });
    await ctx.close();
  },

  /** The customer's phone: heat pump in their room, then they send the two missing items. */
  async customer(browser) {
    const ctx = await newContext(browser, { mobile: true });
    const page = await ctx.newPage();
    await page.goto(`${APP}/share/lindenstrasse-24?ask=nameplate,dob`, { waitUntil: "networkidle", timeout: 120_000 });
    await page.evaluate(() => { for (const k of Object.keys(localStorage)) localStorage.removeItem(k); });
    await page.reload({ waitUntil: "networkidle" });
    await waitForScan(page, 2500);
    await record(page, "customer", async (rec) => {
      rec.mark("start");
      await sleep(700);
      await clickOn(page, page.locator(".share-toggle button", { hasText: "Today" }), { ms: 700 });
      await sleep(1000);
      await clickOn(page, page.locator(".share-toggle button", { hasText: "With heat pump" }), { ms: 600 });
      rec.mark("after");
      await sleep(1300);
      // Scroll to the requests.
      for (let i = 0; i < 26; i++) { await page.mouse.wheel(0, 45); await sleep(28); }
      const asks = page.locator(".asks");
      await asks.scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector(".asks")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      await sleep(900);
      rec.mark("asks");
      await hover(page, page.locator("label.btn", { hasText: "Add photo" }), 700);
      await sleep(250);
      await page.mouse.down(); await sleep(70); await page.mouse.up();
      await page.locator("input[type=file]").setInputFiles(NAMEPLATE);
      rec.mark("photo");
      await sleep(1300);
      const input = page.locator(".ask-form input");
      await clickOn(page, input, { ms: 600 });
      await typeSlow(page, "14 March 1979", 55);
      await sleep(300);
      await clickOn(page, page.locator(".ask-form button"), { ms: 500 });
      rec.mark("sent");
      await sleep(1800);
      rec.mark("end");
    });
    // Hand the answers over to the planner's browser for the "loop closed" clip.
    await ctx.storageState({ path: new URL("../.capture-state.json", import.meta.url).pathname });
    await ctx.close();
  },

  /** Back at the office: the customer's answers already filled the checklist. */
  async "loop-closed"(browser) {
    const state = new URL("../.capture-state.json", import.meta.url).pathname;
    try { readFileSync(state); } catch { throw new Error("Run the customer capture first."); }
    const ctx = await newContext(browser, { storageState: state });
    const page = await ctx.newPage();
    await page.goto(`${APP}${PROJECT}?view=checklist`, { waitUntil: "networkidle", timeout: 120_000 });
    await sleep(1500);
    await record(page, "loop-closed", async (rec) => {
      await sleep(300);
      rec.mark("start");
      await hover(page, page.locator(".cl-summary"), 900);
      await sleep(900);
      await clickOn(page, page.locator(".cl-filters button", { hasText: "Done" }), { ms: 700 });
      await sleep(600);
      const nameplate = page.locator("text=Nameplate of the current heating system").first();
      await nameplate.scrollIntoViewIfNeeded().catch(() => {});
      await hover(page, nameplate, 800);
      rec.mark("nameplate");
      await sleep(2200);
      rec.mark("end");
    });
    await ctx.close();
  },
};
