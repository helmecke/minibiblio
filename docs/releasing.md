# Release guide

This guide is for the maintainer. It explains how to publish a version, how to
build an installer locally, and what still has to be checked before MiniBiblio
replaces a library system in use.

- [Publish a release](#publish-a-release)
- [Build an unsigned installer](#build-an-unsigned-installer)
- [Build a signed installer](#build-a-signed-installer)
- [Verify a signed installer offline](#verify-a-signed-installer-offline)
- [Outstanding acceptance work](#outstanding-acceptance-work)

## Publish a release

The workflow needs the repository setting "Allow GitHub Actions to create and
approve pull requests".

1. Under Actions, run the **Release** workflow from `main` and choose patch, minor
   or major. It opens a pull request from `release/v<version>`.
2. On that pull request, press **Approve workflows to run** to start CI. GitHub
   holds it because a workflow opened the pull request.
3. Merge the pull request. The workflow builds the installer from the merge commit.
   It then creates the tag `v<version>` and a release with
   `MiniBiblio-Setup-<version>.exe` and its `.sha256` file.

If the build or publishing fails, use "Re-run failed jobs". To abandon a version
pull request, close it and delete its branch. Otherwise the next run for that
version fails.

A published release does not show that the
[acceptance work](#outstanding-acceptance-work) was done.

## Build an unsigned installer

```powershell
npm run package:win
npm run test:installer-safety
```

`package:win` is an alias for `package:win:unsigned`. It turns signing off and does
not look at the signing variables. The installer is written to `release/`, which Git
ignores.

The safety check reads the configuration only. It does not prove installation,
shortcuts, upgrades or signing. Test an installer only on a disposable Windows VM,
and do not replace or uninstall an existing Preview there.

To carry a local build to another PC, note its hash first and compare it on that PC
before you start the installer:

```powershell
Get-FileHash '.\release\MiniBiblio Setup 0.5.0.exe' -Algorithm SHA256
```

For a published installer, follow [Install](../README.md#install).

## Build a signed installer

This repository has no trusted signer, so no signed installer exists yet.

1. Provide the certificate in `WIN_CSC_LINK` through a protected environment, such as
   CI secrets or a signing worker. If the certificate has a password, set
   `WIN_CSC_KEY_PASSWORD` too. **Never commit or print these values, or put them in
   the command history.**
2. Run the build:

   ```powershell
   npm run test:signing-mode
   npm run package:win:signed
   ```

`package:win:signed` stops before building if `WIN_CSC_LINK` is missing. This check
does not open the certificate. electron-builder then fails the build if the signature
is missing or invalid.

`test:signing-mode` runs the signed command without signing variables and verifies
that it stops before the build. It uses no certificate or password.

## Verify a signed installer offline

Use a clean Windows 11 x64 VM and disposable data.

1. Copy the signed installer and `win-unpacked` to the VM, and install the trust for
   the certificate chain.
2. Disconnect the network.
3. Verify the signatures and the publisher:

   ```powershell
   $expectedPublisher = 'CN=<authorized publisher subject>'
   $paths = @(
     '.\release\MiniBiblio Setup 0.5.0.exe',
     '.\release\win-unpacked\MiniBiblio.exe'
   )
   foreach ($path in $paths) {
     $signature = Get-AuthenticodeSignature $path
     if ($signature.Status -ne 'Valid') { throw "Invalid signature: $path ($($signature.Status))" }
     if ($signature.SignerCertificate.Subject -ne $expectedPublisher) { throw "Unexpected publisher: $path" }
   }
   Get-FileHash $paths -Algorithm SHA256
   ```

4. Install the package as a standard user.
5. Run `Get-AuthenticodeSignature` on the installed app and on its
   `Uninstall MiniBiblio.exe`. Both must be `Valid` and name the expected publisher.
6. Check backup and restore, the upgrade from the previous library format, and
   [going back](user-guide.md#go-back-to-an-earlier-version).
7. Keep the signature status, the publisher and the hashes with the test record.

## Outstanding acceptance work

Do these before MiniBiblio is used in a library:

- **Installer on a clean PC:** on a clean Windows 11 x64 VM, check install, launch,
  upgrade of the app and the library format, uninstall and offline operation with the
  unsigned installer. Repeat this with a signed installer before you release one.
- **Recovery:** on such a VM, check backup, restore and format upgrades again,
  including file permissions and an abrupt loss of power or process. The local tests
  end the process only. They do not prove recovery from a power loss.
- **Final migration:** a rehearsal with an authorized copy of the old database was
  reported as successful. At the switch, compare the counts and records of the final
  export with a staff member again. Import it before anyone enters acquisitions,
  because the [import removes them](user-guide.md#import-the-earlier-web-application).
  The exporter supports only Alembic revision `a55cdc127c38`.

After every change to dependencies, run `npm audit`, then build and test the installer
again. `npm audit --omit=dev` does not assess Electron, because it is a build
dependency. `package.json` overrides the versions of `tar` and `minimatch` because of
earlier findings.
