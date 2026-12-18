# TigerCraft Valley • Teacher guide

Economy is activity **14**. Keep the old Codespace until you have downloaded the save, opened the new world and checked a returning player. An update to a running server does not move files between Codespaces.

## Friday quick start

1. Create a [Codespace on tigercraft](https://codespaces.new/SMalone16/mc-web-client2026?ref=tigercraft). Run `bash startup.sh --lab 14` for a fresh class. The default session label is `lab`. Wait for Paper to finish starting and Economy to be ready. Use the 8080 link for play.
2. At the end of class, finish trades and have players close menus. In the **Paper console** type `save` without a slash. This briefly pauses play and closes open inventories. Wait for **Saved class.tcsave** before typing `stop`. The sheet captures the moment you save. Repeat `save` if anyone keeps playing.
3. In the Codespace file explorer, right-click `class.tcsave` beside `startup.sh` and select **Download**. Keep it private. The file is excluded from Git and is unencrypted. There is no automatic export or upload.
4. In a new Codespace upload the file beside `startup.sh` **before launching Economy**. In the terminal run

   ```bash
   bash startup.sh --load lab class.tcsave
   bash startup.sh --lab 14
   ```

5. Give each student only their own one-use code from `.tigercraft/named-sessions/lab/economy/private-codes.txt`. They use their original nickname and **Returning on a new device or server?** on the join page. Check `/assets`, inventory and **P** before retiring the old Codespace. For a restart on the same Codespace use only the launch command.

Each `save` refreshes the rows for the current session by player UUID, adds new students and keeps students absent from this session. The sheet is a checksummed JSON file with names, wallet cents, jobs, inventory summaries, seen and caught species, and full restore data. Do not edit it. Keep separate copies for separate classes. Always import the latest copy before resuming a class on another Codespace. A fresh world with a reused nickname can have the same player ID.

## Bring the class from an older session

1. In the old Codespace, type `stop` in Paper. Wait for the lab to exit. Check out the updated client branch in that same Codespace. Keep the existing hidden `.tigercraft` directory.
2. Use the old session name in the export command. The default is `lab`. To see the names, run `ls .tigercraft/named-sessions`. For example, if the old launch used `SESSION=swamp08`, run

   ```bash
   bash startup.sh --save swamp08 class.tcsave
   ```

3. Download `class.tcsave` from the repository root before deleting or rebuilding the old Codespace. If changing Codespaces, upload it to the new repository root. Keep this private. It contains student nicknames and game data. Only import your own trusted backups.
4. Choose an unused session name. Import once, then launch. The two commands can run in the same Codespace as the old class.

   ```bash
   bash startup.sh --load valley01 class.tcsave
   SESSION=valley01 bash startup.sh --lab 14
   ```

5. Players use the same username. A valid existing browser cookie still works. On a new Codespace domain or device, give each student only their own line from `.tigercraft/named-sessions/valley01/economy/private-codes.txt`. They open **Returning on a new device or server?** and enter their code on the join screen. A successful login consumes it. Keep that file off the projector and out of Git.
6. Check `/assets`, inventory and **P**. New parcels start unowned. Stored creatures are still in each player's personal sanctuary, which they can access from a new deed. To start the same class again, use just the launch command. Reimporting creates a separate copy frozen at the export time.

## What moves

The transfer file includes profiles and skins, balances, jobs, daily counters, party and sanctuary creatures, inventory, armor, Ender items, XP, discovery flags, stats and advancements. It omits terrain, builds, placed containers, deeds, permissions and server configuration. Players arrive on Main Street. Position, velocity, beds, old vehicle links and world references reset. Daily counters start on the new world's day zero.

Normal local persistence continues. A clean `stop` saves the local world only. A manual `save` validates the new sheet before replacing the previous one. If a save fails, keep the source session, check disk space and logs, and retain the last verified download. For a stopped session use the offline `--save` command above with an unused filename. The older compressed format is still supported. Neither format is a whole-world backup.

## Main Street

Head west for the shared brick storefronts. From north to south they are the Farm, Sawmill, Butcher, Land Office, General Store, Frost Mart and Clinic, Mining Guild and Armory. The spring is just east of spawn. The north fields are for Farmers. Use `/jobs` anywhere and the emerald row to join. First job is free. A switch costs $5. A separate message confirms the disk save.

Click the powered rail at X 9 to ride north toward the fields and mountain lake, or X 13 for the southern swamp. Space exits anywhere. Both tracks run between Z −158 and +158. The opposite track brings you back. Right-click your own rideable companion to mount it. Use R to aim while mounted and Shift to dismount. On foot, left-click your companion to aim and click a target. Wild creatures are safe from certain attacks on protected land.

## Check classroom performance

Start with `TIGERCRAFT_PERF=1 SESSION=valley01 bash startup.sh --lab 14` for ten-second WebSocket reports. In the Paper console run `economy perf` for TPS, average tick time, player ping, map progress, path counts, outgoing creature bytes and save status. Hold F3 in the game for local FPS and the worst frame in the recent sample.

Allow the first survey to finish when possible. Compare the same route on desktop and Chromebook with one player, then a full class. Record metrics during joining, opening a guild, closing immediately after choosing a job, riding both lines, hitting a moving creature, mounting a companion and casting an attack. Reconnect to confirm the job and fee. High tick times point to server load, high WebSocket round trips or buffered bytes to delivery delays, and long frames with healthy server numbers to the browser. A 20 TPS server has 50 ms per tick.
