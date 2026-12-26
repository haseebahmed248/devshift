# Changelog

Notable changes to DevShift are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and DevShift uses [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- Gaming Mode closes editors and stops dev servers, .NET build servers, and SQL Server LocalDB, then reopens and restarts them when you switch back.
- Gaming Mode switches Windows 11 to the Best performance power mode and restores the previous mode afterward.
- The preview shows how much memory each action frees, and remembers what you untick.
- Activity reports the actual change in available RAM and total CPU usage after a Gaming switch, with a privacy-safe report you can copy.
- Gaming Mode runs development tools it can't close, such as Android emulators, IIS Express, and databases you started yourself, in efficiency mode at low priority. Dev servers it can't restart can be paused instead.
- Paused apps resume as soon as DevShift starts after an interrupted switch, and the tray menu can resume them at any time.
- Setting to start DevShift automatically when Windows starts, minimized directly to the tray.
- `npm.cmd run measure:actions`, which measures how throttling and pausing apps affect a game on your PC.

### Fixed

- Keyboard and screen reader gaps found in an accessibility review.
- DevShift rejected every request from its own window when it was started from a folder whose drive letter was lowercase.

## 0.1.0 - 2026-11-24

First public version.

### Added

- Live dashboard with system-wide CPU and memory sampled every second, plus discovery of running editors, runtimes, databases, Docker, WSL, emulators, and build tools.
- Gaming Mode and Development Mode, which stop and restore approved database services in dependency order.
- Graceful shutdown and relaunch for Node projects launched through DevShift.
- Optional gaming power plan, restored when you switch back.
- Crash-safe recovery journal, so an interrupted switch can be resumed or closed on the next start.
- Activity history, a tray menu, keyboard shortcuts, and a portable Windows build.
