import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.cwd());
const domainFolders = ["fde", "quantum"];
const validCertStatuses = new Set(["active", "beta", "retired", "verify"]);
const validHourSources = new Set(["official", "estimate"]);

function assertNonEmptyString(val, label, errors) {
  if (typeof val !== "string" || val.trim().length === 0) {
    errors.push(`Missing or empty string for ${label}`);
  }
}

function assertIsoDate(val, label, errors) {
  if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
    errors.push(`Invalid date format (expected YYYY-MM-DD) for ${label}: ${String(val)}`);
  }
}

function validateTrack(filePath, domainName) {
  const fileName = `${domainName}/${path.basename(filePath)}`;
  const errors = [];
  let data;

  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return { fileName, ok: false, errors: [`JSON parse error: ${err.message}`], totalHours: 0, moduleCount: 0 };
  }

  assertNonEmptyString(data.id, `${fileName}.id`, errors);
  assertNonEmptyString(data.domain, `${fileName}.domain`, errors);
  assertNonEmptyString(data.ecosystem, `${fileName}.ecosystem`, errors);
  assertNonEmptyString(data.title, `${fileName}.title`, errors);
  assertIsoDate(data.lastVerified, `${fileName}.lastVerified`, errors);

  let totalHours = 0;
  let moduleCount = 0;

  if (!Array.isArray(data.stages) || data.stages.length === 0) {
    errors.push(`${fileName}.stages must be a non-empty array`);
  } else {
    data.stages.forEach((stage, sIdx) => {
      const sLabel = `${fileName}.stages[${sIdx}]`;
      assertNonEmptyString(stage?.id, `${sLabel}.id`, errors);
      assertNonEmptyString(stage?.title, `${sLabel}.title`, errors);
      assertNonEmptyString(stage?.pillar, `${sLabel}.pillar`, errors);

      if (!Array.isArray(stage?.modules) || stage.modules.length === 0) {
        errors.push(`${sLabel}.modules must be a non-empty array`);
      } else {
        stage.modules.forEach((mod, mIdx) => {
          const mLabel = `${sLabel}.modules[${mIdx}]`;
          assertNonEmptyString(mod?.id, `${mLabel}.id`, errors);
          assertNonEmptyString(mod?.title, `${mLabel}.title`, errors);
          assertNonEmptyString(mod?.provider, `${mLabel}.provider`, errors);
          assertNonEmptyString(mod?.url, `${mLabel}.url`, errors);
          assertIsoDate(mod?.lastVerified, `${mLabel}.lastVerified`, errors);

          if (!validHourSources.has(mod?.hourSource)) {
            errors.push(`${mLabel}.hourSource must be one of [official, estimate], got: ${String(mod?.hourSource)}`);
          }

          if (typeof mod?.hours !== "number" || Number.isNaN(mod.hours) || mod.hours < 0) {
            errors.push(`${mLabel}.hours must be a non-negative number, got: ${String(mod?.hours)}`);
          } else {
            totalHours += mod.hours;
            moduleCount += 1;
          }

          if (mod?.units !== undefined && (!Array.isArray(mod.units) || mod.units.some((u) => typeof u !== "string" || !u.trim()))) {
            errors.push(`${mLabel}.units must be an array of non-empty strings when provided`);
          }
        });
      }
    });
  }

  if (!Array.isArray(data.certifications)) {
    errors.push(`${fileName}.certifications must be an array`);
  } else {
    data.certifications.forEach((cert, cIdx) => {
      const cLabel = `${fileName}.certifications[${cIdx}]`;
      assertNonEmptyString(cert?.code, `${cLabel}.code`, errors);
      assertNonEmptyString(cert?.name, `${cLabel}.name`, errors);
      assertNonEmptyString(cert?.issuer, `${cLabel}.issuer`, errors);
      assertIsoDate(cert?.lastVerified, `${cLabel}.lastVerified`, errors);

      if (typeof cert?.required !== "boolean") {
        errors.push(`${cLabel}.required must be a boolean`);
      }

      if (!validCertStatuses.has(cert?.status)) {
        errors.push(
          `${cLabel}.status must be one of [${Array.from(validCertStatuses).join(", ")}], got: ${String(cert?.status)}`
        );
      }

      if (cert?.status === "retired") {
        assertNonEmptyString(cert?.replacedBy, `${cLabel}.replacedBy (required when status is retired)`, errors);
      }
    });
  }

  if (!data.outcomes || typeof data.outcomes !== "object") {
    errors.push(`${fileName}.outcomes must be an object`);
  } else {
    if (!Array.isArray(data.outcomes.targetRoles) || data.outcomes.targetRoles.length === 0) {
      errors.push(`${fileName}.outcomes.targetRoles must be a non-empty array`);
    }
    if (!Array.isArray(data.outcomes.capstoneChecklist) || data.outcomes.capstoneChecklist.length === 0) {
      errors.push(`${fileName}.outcomes.capstoneChecklist must be a non-empty array`);
    }
  }

  return { fileName, ok: errors.length === 0, errors, totalHours, moduleCount };
}

let hasFailure = false;
let totalValidated = 0;

for (const domainName of domainFolders) {
  const dir = path.join(root, "content", domainName);
  if (!fs.existsSync(dir)) continue;

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => path.join(dir, f));

  for (const filePath of files) {
    totalValidated += 1;
    const res = validateTrack(filePath, domainName);
    if (res.ok) {
      console.log(`PASS ${res.fileName}: ${res.moduleCount} modules, ${res.totalHours}h total`);
    } else {
      hasFailure = true;
      console.error(`FAIL ${res.fileName}:`);
      for (const err of res.errors) {
        console.error(`  - ${err}`);
      }
    }
  }
}

if (totalValidated === 0 || hasFailure) {
  process.exit(1);
}