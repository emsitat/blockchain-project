@echo off
title Blockchain Demo Launcher
wsl -d Ubuntu -- bash -lc "cd ~/blockchain-prj/decentralized-credentials && ./start-demo.sh"
pause
