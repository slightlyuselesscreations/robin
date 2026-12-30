<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/lockup-dark.svg">
    <img src="assets/lockup-light.svg" alt="Robin" height="96">
  </picture>
</p>

⚠️ Robin is ready to use, and I consider it feature stable. New features are still planned, so expect rapid development and some breaking changes. Stay on `latest` to be safer. ⚠️

## Robin

A free and self-hosted tracker for the games, movies, shows, books and comics you are looking forward to. Pick what you want, and Robin tells you when it comes out.

Spend less time looking for what's new and more time doing what you love.

### What it does

- **Track:** browse what's coming and monitor anything with one click. Robin follows its release date and tells you if it moves.
- **Notifications:** be reminded of a release when you want to be. Quiet hours hold notifications back, and a digest waits for you when they end.
- **Favourites:** favourite a studio, a series, a character, an actor, a director or a comic artist, and whatever they release next is monitored for you. *Yes, you can favourite all of Marvel. Good luck.*
- **Home:** the next two weeks day by day, with your countdowns beside them.
- **Integrations:** hand what you monitor to the services you already run. All of them are optional.
- **Sign-in:** one account, protected with two factor and passkeys.
- **Backups:** daily encrypted backups of your settings and everything you monitor.
- **Themes:** nine robins to pick from, each with its own colours.
- **On your phone:** a layout of its own, and you can add Robin to your home screen. Installing it as an app needs https.

### Categories

A category appears once you add its source's key in `Settings`. Set up the ones you care about and ignore the rest.

| Category | Source | What you get | Works with |
|---|---|---|---|
| **Games** | IGDB | Upcoming PC, PlayStation, Xbox and Nintendo games | Prowlarr and qBittorrent, PC games only |
| **Screens** | TMDB | Upcoming movies and shows for your region | Radarr and Sonarr |
| **Books** | Hardcover | Upcoming books, and your `Want to Read` list on Hardcover | |
| **Comics** | Metron | Every comic released each week, with the #1 issues marked | Suwayomi |

- **Prowlarr and qBittorrent:** Robin searches for a monitored PC game, checks what it finds with PreDB and hands it to qBittorrent. When PreDB can't vouch for a release, Robin asks you, and keeps checking in case PreDB does later.
- **Radarr and Sonarr:** what you already have is marked around Robin, and what you monitor can be added to them, by itself or by hand.
- **Suwayomi:** browse its source from Robin and add comics to its library.

### What it is not

- **Not a downloader:** Robin hands that job to your own services.
- **Not a request handler:** there is one account and no requests to approve. [Seerr](https://seerr.dev/) does that well.
- **Not a library manager, player or backlog:** once something is out and you have been told, Robin forgets about it.

## Install

You need a machine with Docker. Save this as `docker-compose.yml` in an empty folder:

```yaml
services:
  robin:
    image: ghcr.io/slightlyuselesscreations/robin:latest
    container_name: robin
    restart: unless-stopped
    # The user that owns the data folder. Run `id` to see yours.
    user: '1000:1000'
    ports:
      - '8080:8080'
    environment:
      # The time zone your notifications follow, such as Europe/Paris.
      TZ: UTC
    volumes:
      - ./data:/data
      # Backups can also go on another disk, so losing ./data does not lose them too.
      # - /mnt/backup/robin:/data/backups
```

Then create the data folder, with the same user as above, and start it:

```bash
mkdir -p data && sudo chown 1000:1000 data
docker compose up -d
docker compose logs robin
```

The log shows a one-time password for the first sign-in. Open `http://your-server:8080`, sign in as `admin` with it, and choose your own name and password. Setup walks you through the rest, and you can change all of it later in `Settings`.

### Update

```bash
docker compose pull && docker compose up -d
```

Make a backup first, in `Settings` -> `Backups`.

### On the internet

I don't recommend it: Robin is made for your own network. To reach it from elsewhere, use a VPN. `Passkeys` only work over https.

### Forgot the password?

```bash
docker compose exec robin python -m robin.auth reset
```

It prints a new one-time password, turns off two factor, removes your passkeys and signs you out everywhere.

## Contribute

Bug reports and ideas are welcome in Issues. Code contributions are only accepted in direct collaboration with human programmers, and fully AI-generated ones are not.

Report a security problem privately through the Security tab.

## Support

Robin is free, and donating unlocks nothing extra. If you’d like to support it anyway:

- **Ko-fi:** [slightlyuselesscreations](https://ko-fi.com/slightlyuselesscreations)
- **Bitcoin (BTC):** `bc1q83gy5tdnt267wwr5tdjzq2n9d4r0yznp6stpez`
- **Ethereum (ETH):** `0xDf8751F392D5087B67134d2AFd8248a48aEf396A`

| Bitcoin (BTC) | Ethereum (ETH) |
| :---: | :---: |
| <img src="assets/qr-btc.png" width="180" alt="QR code of the Bitcoin address"> | <img src="assets/qr-eth.png" width="180" alt="QR code of the Ethereum address"> |

## Attributions

Robin wouldn’t exist without the tireless work of all its data sources:

- [IGDB](https://www.igdb.com): games
- [TMDB](https://www.themoviedb.org): movies and shows
- [Hardcover](https://hardcover.app): books
- [Metron](https://metron.cloud): comics
- [PreDB](https://predb.net): release checks

the projects it can work with:

[Prowlarr](https://prowlarr.com), [qBittorrent](https://www.qbittorrent.org), [Radarr](https://radarr.video), [Sonarr](https://sonarr.tv) and [Suwayomi](https://github.com/Suwayomi/Suwayomi-Server).

its tech stack:

[FastAPI](https://fastapi.tiangolo.com), [SQLite](https://sqlite.org), [httpx](https://www.python-httpx.org), [Apprise](https://github.com/caronc/apprise), [React](https://react.dev), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com), [shadcn/ui](https://ui.shadcn.com) and [TanStack](https://tanstack.com). Icons are from [Lucide](https://lucide.dev), and the typeface is [Geist](https://vercel.com/font).

and the skills and plugins used to build it:

- In [Claude Code](https://claude.com/product/claude-code): [Ponytail](https://github.com/DietrichGebert/ponytail) by DietrichGebert and [Logo Design Skill](https://github.com/kaankiziltug/logo-design-skill) by kaankiziltug

I urge you to look at all of these projects yourself.

## License

Robin is licensed under the [GNU AGPL v3](LICENSE). You are free to use it, change it and share it. If you run a changed version of Robin for other people, you have to share your changes with them too.

## Disclaimers

This product uses the TMDB API but is not endorsed or certified by TMDB.

Robin is not affiliated with any of its data sources, or with the projects it can work with. Titles, covers and artwork belong to their owners.
