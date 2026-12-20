# Orca Together

Group chat in the Orca sidebar. Share progress, screenshots, code blocks and reactions while you work. An independent community plugin for Orca desktop 1.4.290 or newer.

## Install and join

1. Download this repository as a ZIP and extract it. Run `orca plugin install .` in the folder containing `orca-plugin.json`. You can also supply the GitHub URL to the install command.
2. Review the code and access before running the approval command printed by Orca. The Node worker runs under your OS account. It uses plugin storage and the encrypted secret store. No npm setup is needed.
3. Open **Orca Together** in the right sidebar. Choose **Create**, enter a name and optionally a room title. Keep EMQX for a quick trial or select another transport. Copy the invite from room settings and share it privately.
4. Other members select **Join**, enter their name and paste the invite. Verify custom endpoints before joining. Click the room title for presence, or your status above the composer to set it manually.

Enter sends, Shift+Enter inserts a newline. Paste an image, choose a file or capture a region and review before sending. Windows uses a bundled PowerShell area picker. macOS uses screencapture and Linux needs gnome-screenshot. OS restrictions can disable capture. Use paste as a fallback.

## Limits and trust

The invite is a reusable shared key. Anyone with it can read traffic and claim a name. Create a new room to rotate it. No forward secrecy or independent security audit. Public test relays can observe traffic metadata and may disconnect. Do not share sensitive material. WSS endpoints must accept MQTT 3.1.1, anonymous connections and binary messages. LAN mode listens on a selected private IPv4 interface at TCP 49381 while the host is running.

One room per profile. Keep the panel open for reliable delivery. Only the latest 120 messages or about 465 KB are stored locally. Images are compressed. Delivery counts are receipts from clients. Retries stop after the first receipt. There is no server history or guaranteed offline catch-up. Leaving clears this device's room history and invite.

[Back to the project](../README.md)
