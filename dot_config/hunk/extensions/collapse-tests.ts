import type { HunkExtensionAPI } from "hunkdiff/extension";

const TEST_FILE =
  /(^|\/)(__tests__|__snapshots__|tests?)\/|[._-](test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$|\.snap$/;

export default function (hunk: HunkExtensionAPI) {
  let collapsed = true;
  // Files the user flipped away from the current default, by path: ids change on reload.
  const flipped = new Set<string>();

  hunk.transformChangeset((changeset, ctx) => {
    let hidden = 0;
    const files = changeset.files.map((file) => {
      if (!TEST_FILE.test(file.path) || collapsed === flipped.has(file.path)) return file;
      hidden += 1;
      return { ...file, metadata: { ...(file.metadata as object), hunks: [] } };
    });
    if (hidden) ctx.notify(`${hidden} test files collapsed (x: this file, X: all)`);
    return { ...changeset, files };
  });

  hunk.registerCommand(
    { id: "toggle-file", title: "Expand or collapse this test file", key: "x" },
    (ctx) => {
      const path = ctx.selection.file?.path;
      if (!path || !TEST_FILE.test(path)) {
        ctx.notify("Not a test file");
        return;
      }
      if (!flipped.delete(path)) flipped.add(path);
      ctx.commands.execute("hunk.app.refresh");
    },
  );

  hunk.registerCommand(
    { id: "toggle-all", title: "Expand or collapse all test files", key: "X" },
    (ctx) => {
      collapsed = !collapsed;
      flipped.clear();
      ctx.commands.execute("hunk.app.refresh");
    },
  );
}
