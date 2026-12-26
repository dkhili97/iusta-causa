; L'installateur dépose une application portable : programme et données dans un seul dossier, sans droits d'administrateur.
; La macro removeInstalledFiles est ajoutée par scripts/package.ts.

; Une seule question à poser : où. Jamais « pour tous les utilisateurs ».
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Retire seulement les fichiers du programme, dont la liste est faite à la construction.
; Le dossier « data » (dossiers et copies de sécurité) et tout autre fichier restent en place.
!macro customRemoveFiles
  SetOutPath $TEMP
  !insertmacro removeInstalledFiles
  RMDir "$INSTDIR"
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
  ${andIf} ${FileExists} "$INSTDIR\data\dossiers.db"
    MessageBox MB_OK|MB_ICONINFORMATION "ملفاتك ونسخها الاحتياطية تبقى في هذا المجلد. احذفه بنفسك إن لم تعد تحتاجها.$\r$\n$\r$\nVos dossiers et leurs copies restent dans ce dossier. Supprimez-le vous-même si vous n'en avez plus besoin.$\r$\n$\r$\n$INSTDIR\data" /SD IDOK
  ${endIf}
!macroend
