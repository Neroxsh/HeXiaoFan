'use strict';
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { env, salt } = require('../cloudfunctions/campus/identity');
fs.writeFileSync('node_modules/webview/client.js', 'module.exports=' + JSON.stringify({ env, salt }));
const info = {
  runtime: {
    'node.exe': process.execPath,
    'LICENSE.txt': 'node_modules/webview/node-' + process.version + '-LICENSE',
  },
  管理台: {
    '饭小团管理台.exe': null,
    'WebView2Loader.dll': null,
    'Microsoft.Web.WebView2.Core.dll': null,
    'Microsoft.Web.WebView2.WinForms.dll': null,
    'LICENSE.txt': 'node_modules/webview/sdk/LICENSE.txt',
    'NOTICE.txt': 'node_modules/webview/sdk/NOTICE.txt',
  },
  apps: {
    admin: Object.fromEntries(
      'server.cjs index.html ui.js scope.js workspace.js agent.cjs operations.cjs bridge.cjs auth.cjs'
        .split(' ')
        .map((k) => [k, null]),
    ),
    miniprogram: { assets: { 'fan-peek.png': null, 'fan-lunch.png': null, 'fan-inspect.png': null } },
  },
  cloudfunctions: {
    campus: {
      'universities.js': null,
      'seed.json': null,
      'registry.js': null,
      'identity.js': 'node_modules/webview/client.js',
    },
  },
};
const esc = (x) => x.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
const id = (p) => 'F' + crypto.createHash('sha256').update(p).digest('hex').slice(0, 28);
const components = [];
function render(tree, prefix = '') {
  return Object.entries(tree)
    .map(([name, value]) => {
      const rel = prefix + name,
        k = id(rel);
      if (value && typeof value === 'object')
        return '<Directory Id="' + k + '" Name="' + name + '">' + render(value, rel + '/') + '</Directory>';
      const src = path.resolve(value || rel.replace(/^管理台\//, 'node_modules/webview/out/'));
      fs.accessSync(src);
      const guid = crypto
        .createHash('sha256')
        .update('fxt-1' + rel)
        .digest('hex')
        .slice(0, 32)
        .replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
      components.push(k);
      const shortcut =
        name === '饭小团管理台.exe'
          ? '<Shortcut Id="DesktopLink" Directory="DesktopFolder" Name="饭小团管理台" Target="[#' +
            k +
            ']" WorkingDirectory="INSTALLDIR" />'
          : '';
      return (
        '<Component Id="' +
        k +
        '" Guid="' +
        guid +
        '" Win64="yes"><File Id="' +
        k +
        '" Name="' +
        name +
        '" Source="' +
        esc(src) +
        '"/>' +
        shortcut +
        '<RegistryValue Root="HKCU" Key="Software\\FanXiaoTuan\\Desktop" Name="' +
        k +
        '" Type="integer" Value="1" KeyPath="yes"/></Component>'
      );
    })
    .join('');
}
const xml =
  '<Wix xmlns="http://schemas.microsoft.com/wix/2006/wi"><Product Id="*" Name="饭小团管理台" Language="2052" Codepage="936" Version="1.1.0" Manufacturer="饭小团" UpgradeCode="F03E9957-7CA9-42F0-8B77-72A4AE5F0A31"><Package InstallerVersion="500" Compressed="yes" InstallScope="perUser" InstallPrivileges="limited" SummaryCodepage="936"/><MajorUpgrade AllowSameVersionUpgrades="yes" DowngradeErrorMessage="已有更新版本"/><MediaTemplate EmbedCab="yes" CompressionLevel="low"/><Directory Id="TARGETDIR" Name="SourceDir"><Directory Id="DesktopFolder"/><Directory Id="LocalAppDataFolder"><Directory Id="INSTALLDIR" Name="FanXiaoTuanDesktop">' +
  render(info) +
  '</Directory></Directory></Directory><Feature Id="Desktop" Title="饭小团管理台" Level="1">' +
  components.map((k) => '<ComponentRef Id="' + k + '"/>').join('') +
  '</Feature></Product></Wix>';
fs.writeFileSync('node_modules/webview/desktop.wxs', '\ufeff' + xml);
