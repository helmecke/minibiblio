import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { UUID } from "builder-util-runtime";
import { finalGuid, isFinalInstallation } from "./installed-guard.mjs";
import { getWindowsInstallationDirName } from "app-builder-lib/out/targets/targetUtil.js";

const text = async path => readFile(new URL(path, import.meta.url), "utf8");
const pkg = JSON.parse(await text("../package.json"));
const lock = JSON.parse(await text("../package-lock.json"));
const nsis = await text("./installer.nsh");
const template = name => text(`../node_modules/app-builder-lib/templates/nsis/${name}`);
const installer = await template("installer.nsi");
const section = await template("installSection.nsh");
const multiUser = await template("multiUser.nsh");
const installUtil = await template("include/installUtil.nsh");
const guid = UUID.v5("org.minibiblio.desktop", UUID.parse("50e065bc-3134-11e6-9bab-38c9862bdaf3"));

assert.equal(pkg.name, "minibiblio-circulation");
assert.equal(lock.name, pkg.name);
assert.equal(lock.packages[""].name, pkg.name);
assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, pkg.version);
assert.equal(lock.packages[""].version, pkg.version);
assert.equal(pkg.build.appId, "org.minibiblio.desktop");
assert.notEqual(pkg.build.appId, "org.minibiblio.circulation-preview");
assert.equal(pkg.build.nsis.guid, guid);
assert.equal(pkg.build.nsis.guid, finalGuid);
assert.notEqual(guid, "16062002-0646-518b-92e8-1326b09fb2e0");
assert.equal(pkg.productName, "MiniBiblio");
assert.equal(pkg.build.productName, "MiniBiblio");
assert.equal(pkg.build.win.executableName, "MiniBiblio");
assert.equal(getWindowsInstallationDirName({ productFilename: pkg.build.productName, sanitizedName: pkg.name }, true), "MiniBiblio", "stock assisted NSIS resolves the MiniBiblio directory name");
assert.equal(pkg.build.nsis.shortcutName, "MiniBiblio");
assert.equal(pkg.build.nsis.include, "build/installer.nsh");
assert.equal(pkg.build.nsis.oneClick, false);
assert.equal(pkg.build.nsis.perMachine, false);
assert.equal(pkg.build.nsis.allowElevation, false);
assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, false);
assert.equal(pkg.build.nsis.deleteAppDataOnUninstall, false);
assert.match(nsis, /!macro customInstallMode\s+StrCpy \$isForceCurrentInstall "1"/);
assert.ok(nsis.includes('${GetOptions} $R0 "/allusers" $R1'));
assert.ok(nsis.includes('!define APP_INSTALLER_STORE_FILE "minibiblio-desktop-updater\\installer.exe"'), "do not overwrite the historical package-name-derived Preview installer cache");
assert.ok((await template("multiUserUi.nsh")).includes("!insertmacro customInstallMode"));
assert.ok(installer.includes("!insertmacro customInit"));
assert.ok(section.includes("!insertmacro uninstallOldVersion SHELL_CONTEXT"), "stock final upgrade handling remains");
assert.ok(multiUser.includes('StrCpy $0 "$LocalAppData\\Programs"'));
assert.ok(multiUser.includes('StrCpy $INSTDIR "$0\\${APP_FILENAME}"'));
assert.ok(multiUser.includes('StrCpy $INSTDIR $perUserInstallationFolder'), "future final upgrades retain registered paths");
assert.ok(installUtil.includes('StrCpy $0 "$0 --updated"'), "stock upgrades preserve app data");
assert.doesNotMatch(nsis, /^\s*(?:RMDir|Delete|Rename|ExecWait|WriteReg\w*|DeleteReg\w*|SetRegView)\b/m);
assert.doesNotMatch(nsis, /MiniBiblioAbsent|MiniBiblioPreflight|16062002-0646-518b-92e8-1326b09fb2e0/);

for (const registration of [
  { PSChildName: "16062002-0646-518b-92e8-1326b09fb2e0", DisplayName: "minibiblio Circulation Preview 0.2.0" },
  { PSChildName: "unrelated", DisplayName: "MiniBiblio Preview" },
  { PSChildName: "unrelated", DisplayName: "MiniBiblio-Desktop" },
  { PSChildName: "unrelated", DisplayName: "Some MiniBiblio utility" }
]) assert.equal(isFinalInstallation(registration), false, "Preview/unrelated registrations are not final");
for (const registration of [
  { PSChildName: finalGuid, DisplayName: "" },
  { PSChildName: finalGuid.toUpperCase(), DisplayName: "Unknown" },
  { PSChildName: "other", DisplayName: "MiniBiblio" },
  { PSChildName: "other", DisplayName: "MiniBiblio 0.3.0" },
  { PSChildName: "other", DisplayName: "MiniBiblio 0.4.0-beta.1" }
]) assert.equal(isFinalInstallation(registration), true);
console.log("PASS: distinct final identity, stock per-user target/upgrade templates, Preview-independent final guard (static only; no installer executed).");
