Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
Set shell = CreateObject("WScript.Shell")
shell.CurrentDirectory = root
shell.Environment("PROCESS")("VMP_DESKTOP") = "1"
shell.Run """" & root & "\node\node.exe"" """ & root & "\app\dist\server.js""", 0, False
