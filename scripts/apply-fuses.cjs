const path = require('node:path');
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses');

exports.default = async function applyElectronFuses(context) {
  const { electronPlatformName, appOutDir, packager } = context;
  const ext =
    electronPlatformName === 'win32'
      ? '.exe'
      : electronPlatformName === 'darwin'
        ? '.app'
        : '';

  const exeName =
    electronPlatformName === 'linux'
      ? packager.executableName || packager.appInfo.productFilename
      : packager.appInfo.productFilename;
  const executablePath =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${exeName}.app`)
      : path.join(appOutDir, `${exeName}${ext}`);

  console.log(`[fuses] Hardening Electron binary: ${executablePath}`);

  await flipFuses(executablePath, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });
};
