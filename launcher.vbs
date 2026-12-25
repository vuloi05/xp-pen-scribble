Set ws = CreateObject("Wscript.Shell")
ws.Run "powershell.exe -Sta -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\Users\loivt\Downloads\write\run.ps1""", 0, False
