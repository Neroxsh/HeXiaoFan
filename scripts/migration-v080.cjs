// Offline, read-only migration check. V0.8 uses lazy optional fields, no backfill.
const fs = require("node:fs");
const collections = [
  "accounts",
  "venues",
  "windows",
  "dishes",
  "submissions",
  "uploads",
  "ocrQuota",
  "ratings",
  "ratingStats",
  "ranking",
  "revisions",
  "merchantClaims",
  "plans",
  "planCounts",
];
function plan(data) {
  const report = {
    requiredWrites: 0,
    createCollections: [],
    deleteCollections: [],
    warnings: [],
    checked: [],
  };
  for (const name of collections) {
    const c = data["hxf_" + name] || data[name];
    if (!c) continue;
    report.checked.push(name);
    const docs = Object.values(c);
    if (
      name === "revisions" &&
      docs.some(
        (r) =>
          /^home(jinming|minglun|longzihu)$/.test(r.id || r._id) &&
          r.action !== "homeCurrent",
      )
    )
      report.warnings.push(
        "Existing home settings key collision. Stop before saving settings.",
      );
    if (
      name === "ratings" &&
      docs.some((r) => r.anonymous === false && r.comment && !r.authorName)
    )
      report.warnings.push(
        "Check signed comments without a name snapshot. Do not infer names for legacy ratings.",
      );
    if (name === "windows" && docs.some((r) => r.changeType && !r.archived))
      report.warnings.push(
        "Check the state of windows with a recorded change.",
      );
    if (
      name === "submissions" &&
      docs.some(
        (r) =>
          r.kind === "windowChange" &&
          ["pending", "processing"].includes(r.status),
      )
    )
      report.warnings.push(
        "Keep the matching window change handler until pending changes are resolved.",
      );
    if (name === "plans") {
      for(const row of docs.filter(d=>d.type==='campus-v1')){
        if(!/^c[a-f0-9]{28}$/.test(row.id)||!row.schoolId||!row.name||!row.school||!row.search||!['pending','approved','rejected'].includes(row.status))
          report.warnings.push('Review malformed school directory entry before publishing.');
      }
      const pairs = docs.filter((d) => d.type === "pair-v1");
      if (
        pairs.some(
          (r) =>
            !Number.isFinite(r.expires) ||
            !r.host ||
            (r.expires > 0 &&
              (!r.proof || !Array.isArray(r.ids) || !Array.isArray(r.likes))),
        )
      )
        report.warnings.push(
          "Check malformed pair invitations before enabling sharing.",
        );
      if (
        pairs.some(
          (r) => r.expires > 0 && r.expires <= Date.now() && r.likes?.length,
        )
      )
        report.warnings.push(
          "Expired pair choices remain. Review retention with the owner.",
        );
    }
    if (name === "venues" && docs.some((v) => !Array.isArray(v.floors)))
      report.warnings.push("Verify legacy venue floors manually.");
    if (name === "submissions" && docs.some((v) => v.status === "processing"))
      report.warnings.push(
        "Finish in-progress approvals with the matching code version.",
      );
  }
  return report;
}
if (require.main === module) {
  const file = process.argv[2];
  if (!file)
    throw Error("Provide a local, sanitized collection export JSON file.");
  const result = plan(JSON.parse(fs.readFileSync(file, "utf8")));
  console.log(JSON.stringify(result, null, 2));
  if (!result.checked.length || result.warnings.length) process.exitCode = 1;
}
module.exports = { plan };
