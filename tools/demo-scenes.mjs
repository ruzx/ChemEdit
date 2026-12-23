// What the demo shows, step by step (used by record-demo.mjs).
export default async function ({ p, scene, hold, move, click, press, type, at, deck }) {
  const nav = (t) => click(`nav a:has-text("${t}"), aside a:has-text("${t}")`);
  /** the drawn point that is highest (up) or lowest, in window coordinates */
  const tip = (up) => p.evaluate((up) => {
    const svg = document.querySelector(".ed-host svg.ce-canvas"); let best = null;
    for (const l of svg.querySelectorAll("line")) { const m = l.getScreenCTM(); for (const k of ["1", "2"]) { const q = new DOMPoint(+l.getAttribute("x" + k), +l.getAttribute("y" + k)).matrixTransform(m); if (!best || (up ? q.y < best[1] : q.y > best[1])) best = [q.x, q.y]; } }
    return best;
  }, up);

  await scene("draw", "Draw structures; formula and mass follow as you go");
  await p.evaluate(() => { location.hash = "#/library"; });
  await hold(900, 900);
  await click('button:has-text("New structure")'); await hold(500);
  await click('.ed-host button[title^="Benzene"]'); await hold(200);
  const [cx, cy] = await at(".ed-host svg.ce-canvas");
  await move(cx, cy); await press(); await hold(300);
  await click('.ed-host button[title^="Zoom in"]'); await press(); await press(); await hold(300);
  await click('.ed-host button[title^="Single bond"]'); await hold(150);
  for (const [up, key] of [[true, "n"], [false, "o"]]) {
    await move(...(await tip(up))); await press(); await hold(350);
    await move(...(await tip(up))); await p.keyboard.press(key); await hold(500);
  }
  await hold(1000);
  await p.locator(".ed-name").fill("4-aminophenol");
  await click(".ed-bar button.primary"); await hold(500);
  await click('.ed-bar button:has-text("Back")'); await hold(900, 900);

  await scene("office", "Open ChemDraw drawings straight from PowerPoint, Word and Excel");
  const chooser = p.waitForEvent("filechooser");
  await click('button:has-text("Import files")');
  await (await chooser).setFiles({ name: "Group meeting.pptx", mimeType: "application/octet-stream", buffer: deck() });
  await p.waitForSelector(".office-item"); await hold(2200, 500);
  await click(".office-item"); await hold(1300, 600);

  await scene("lineup", "Line up structures and arrows with one command");
  await p.keyboard.press("Control+a"); await hold(600);
  await p.keyboard.press("Control+k"); await hold(400);
  await type("line up"); await hold(700);
  await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Enter"); await hold(700);
  await p.keyboard.press("Escape"); await hold(1600);
  await click(".ed-bar button.primary"); await hold(400);
  await click('.ed-bar button:has-text("Back")'); await hold(500, 700);

  await scene("notebook", "Lab notebook: scheme, amounts and yield in one note");
  await nav("Lab notebook"); await hold(1300, 1200);
  await click('text=EXP-006'); await hold(2800, 1500);

  await scene("routes", "Route map, built from your experiments");
  await nav("Routes"); await hold(1200, 1500);
  await click('text=/Route \\d.*lidocaine/'); await hold(500, 700);
  const zoom = p.locator("select").filter({ hasText: "Fit" });
  await move(...(await at(zoom))); await zoom.selectOption({ label: "75%" }); await hold(2400, 900);

  await scene("nmr", "Predicted ¹H and ¹³C NMR, offline");
  await nav("Spectra"); await hold(500, 1000);
  await click('button:has-text("Predict NMR")'); await hold(400, 600);
  await click(".app-dlg input"); await p.keyboard.type("Cc1cccc(C)c1NC(=O)CN(CC)CC"); await hold(700);
  await click('.app-dlg button:has-text("¹H")'); await hold(3000, 1800);

  await scene("end", "ChemEdit: free, offline, open source"); await hold(2200);
}
