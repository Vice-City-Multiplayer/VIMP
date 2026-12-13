' Opens the VODKA-MP launcher without a console window.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = dir
sh.Run """" & dir & "\node\node.exe"" """ & dir & "\app\src\launcher\main.js""", 0, False
