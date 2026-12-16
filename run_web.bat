@echo off
title Mo Phong Lai Xe Toyota Vios 1.5E MT - Web 3D
echo Dang khoi dong Web Server tai http://127.0.0.1:8173 ...
start "" "http://127.0.0.1:8173"
"C:\Program Files\Blender Foundation\Blender 5.3\5.3\python\bin\python.exe" "%~dp0server.py" 8173
pause
