#ifndef LawVersion
  #define LawVersion "0.1.0"
#endif
#ifndef DshVersion
  #define DshVersion "0.2.2"
#endif
#ifndef SuiteRepo
  #define SuiteRepo "realTaki/dsh-for-law"
#endif
#ifndef SuiteCommitSha
  #define SuiteCommitSha ""
#endif
#ifndef UpstreamExePath
  #error "UpstreamExePath must be passed via /DUpstreamExePath=..."
#endif
#ifndef SuiteTgzPath
  #error "SuiteTgzPath must be passed via /DSuiteTgzPath=..."
#endif
#ifndef SuiteTgzName
  #error "SuiteTgzName must be passed via /DSuiteTgzName=..."
#endif
#ifndef OutputDir
  #define OutputDir "..\..\..\dist-installer"
#endif
#ifndef OutputBaseName
  #define OutputBaseName "DSH-Legal-Suite-" + LawVersion + "-dsh-" + DshVersion + "-win-x64"
#endif

[Setup]
AppId={{8F6C6C1C-2E77-4A9F-B2AA-5B0D8E9B7D12}
AppName=DeepSeek Harness 法律工作台
AppVersion={#LawVersion}
AppPublisher=dsh-for-law
DefaultDirName={localappdata}\DSH-Legal-Suite-Installer
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
Compression=lzma2/normal
SolidCompression=yes
Uninstallable=no
OutputDir={#OutputDir}
OutputBaseFilename={#OutputBaseName}
WizardStyle=modern

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Files]
Source: "{#UpstreamExePath}"; DestDir: "{tmp}"; DestName: "deepseek-harness-official-setup.exe"; Flags: deleteafterinstall
Source: "{#SuiteTgzPath}"; DestDir: "{%USERPROFILE}\.dsh\bundles"; DestName: "{#SuiteTgzName}"; Flags: ignoreversion

[Run]
; Step 1: Run the untouched, officially signed DeepSeek Harness Windows installer silently.
Filename: "{tmp}\deepseek-harness-official-setup.exe"; Parameters: "/S"; StatusMsg: "正在安装官方 DeepSeek Harness 桌面版..."; Flags: waituntilterminated

[Code]
function FindDshCliInRoot(const RootDir: String): String;
var
  FindRec: TFindRec;
  DirPath, Candidate: String;
begin
  Result := '';
  if not DirExists(RootDir) then Exit;
  if FindFirst(AddBackslash(RootDir) + '*', FindRec) then
  begin
    try
      repeat
        if (FindRec.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
        begin
          if (FindRec.Name <> '.') and (FindRec.Name <> '..') then
          begin
            DirPath := AddBackslash(RootDir) + FindRec.Name;
            Candidate := AddBackslash(DirPath) + 'resources\runtime\cli\bin\dsh.cmd';
            if FileExists(Candidate) then
            begin
              Result := Candidate;
              Exit;
            end;
            Candidate := AddBackslash(DirPath) + 'resources\runtime\cli\bin\dsh.exe';
            if FileExists(Candidate) then
            begin
              Result := Candidate;
              Exit;
            end;
          end;
        end;
      until not FindNext(FindRec);
    finally
      FindClose(FindRec);
    end;
  end;
end;

function FindDshCli(): String;
begin
  Result := FindDshCliInRoot(ExpandConstant('{localappdata}\Programs'));
  if Result <> '' then Exit;
  Result := FindDshCliInRoot(ExpandConstant('{autopf}'));
end;

function RunDshPluginAdd(const DshCli, Spec: String): Boolean;
var
  ResultCode: Integer;
  Params: String;
begin
  Params := '/C ""' + DshCli + '" plugin --profile desktop add "' + Spec + '""';
  Result := Exec(ExpandConstant('{cmd}'), Params, '', SW_HIDE, ewWaitUntilTerminated, ResultCode) and (ResultCode = 0);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  DshCli, TgzPath, GitSpec: String;
  Installed: Boolean;
begin
  if CurStep <> ssPostInstall then Exit;

  DshCli := FindDshCli();
  if DshCli = '' then
  begin
    MsgBox('未找到 DeepSeek Harness CLI，请先手动打开一次 DeepSeek Harness 后再通过「插件 → 添加插件」安装法律套件。', mbError, MB_OK);
    Exit;
  end;

  TgzPath := ExpandConstant('{%USERPROFILE}\.dsh\bundles\{#SuiteTgzName}');
  Installed := False;

  if ('{#SuiteRepo}' <> '') and ('{#SuiteCommitSha}' <> '') then
  begin
    GitSpec := 'git+https://github.com/{#SuiteRepo}.git#{#SuiteCommitSha}';
    Installed := RunDshPluginAdd(DshCli, GitSpec);
  end;

  if not Installed then
  begin
    if not RunDshPluginAdd(DshCli, TgzPath) then
      MsgBox('法律套件预装失败，请打开 DeepSeek Harness 后在「插件 → 添加插件」中选择：' + #13#10 + TgzPath, mbError, MB_OK);
  end;
end;

