# 🎧 Spotify : Current Track

![NodeJS and Spotify Logo](https://image.prntscr.com/image/FHtaiEkPTjalgfKIupVZWg.png)

Shows what you are currently playing on Spotify in your stream. It runs locally on your computer and gives you:

- a **text file** for OBS, with a format you can change
- an **overlay** with cover and progress bar, as an OBS browser source
- a **history** of all tracks played during a stream

Songs and podcast episodes are supported.

## Setup

You need [Node.js](https://nodejs.org) 22.1 or newer and a Spotify account with Premium, which Spotify requires for creating an app.

```bash
git clone https://github.com/turbopasi/spotify-current-track
cd spotify-current-track
npm start
```

There is nothing to install. The first start guides you through the rest:

1. The Spotify dashboard opens. Create an app there with the redirect URI `http://127.0.0.1:8888/callback` and the "Web API".
2. Copy the **client ID** of the app into the console. You do not need the client secret.
3. The Spotify login opens. Allow access, done.

From then on, `npm start` is all you need. Spotify logins expire after 180 days. The console reminds you two weeks before, so it does not happen in the middle of a stream.

## Using it in OBS

- **Text:** add a text source, enable reading from a file and select `output/song.txt`.
- **Overlay:** add a browser source with the URL `http://127.0.0.1:8888/overlay`, width 480 and height 124. See [Overlay options](#overlay-options) to change its look.

If nothing is playing, or during pauses and ads, the text file is empty and the overlay is hidden.

### Overlay options

Add options to the URL, so every scene can have its own look:

```text
http://127.0.0.1:8888/overlay?theme=light&accent=1db954&cover=off
```

| Option | Values | Default | Description |
| --- | --- | --- | --- |
| `theme` | `dark`, `light`, `clear` | `dark` | Colors. `clear` has no background. |
| `accent` | hex color without `#` | depends on theme | Color of the progress bar |
| `width` | `240` to `1920` | `480` | Width in pixels. Use the same width in OBS. |
| `cover` | `on`, `off` | `on` | Show the cover |
| `progress` | `on`, `off` | `on` | Show progress bar and time |
| `album` | `on`, `off` | `off` | Show the album next to the artist |

Invalid values are ignored. Long titles scroll automatically. For everything else, use the "Custom CSS" field of the browser source in OBS.

## Settings

The first start creates `config.json` with all settings. Restart the app after changing it. Only the client ID is stored separately, as `SPOTIFY_CLIENT_ID` in `.env`.

| Setting | Default | Description |
| --- | --- | --- |
| `port` | `8888` | Port of the local web server. The redirect URI in the dashboard can stay as it is. |
| `outputFile` | `"output/song.txt"` | Text file to write, e.g. `"C:/Stream/song.txt"`. Use `/` instead of `\`. |
| `textFormat` | `"{progress} / {duration} - {song} by {artist}"` | Content of the text file. `{album}` is available as well. |
| `idleText` | `""` | Text to show if nothing is playing |
| `history` | `true` | `false` disables the track lists in `output/history` |

## How it works

- The login uses the [Authorization Code flow with PKCE](https://developer.spotify.com/documentation/web-api/concepts/authorization-code-pkce-flow), which Spotify recommends for apps that run on the user's computer.
- Spotify is asked every 5 seconds, and right after the end of a track. In between, the app counts the time itself to save requests.
- If Spotify limits the number of requests, the app waits as long as Spotify asks it to.

## Security

- There is no client secret, so it cannot leak.
- The web server can only be reached from your own computer.
- The app can only read what you are currently playing (`user-read-currently-playing`).
- ⚠️ Your login is stored **unencrypted** in `token/session.json`. Never share this file. On Linux and macOS, only your user can read it. On Windows, it inherits the permissions of the folder.
- To revoke access, remove the app in your [Spotify account](https://www.spotify.com/account/apps/) and delete `token/session.json`.

## Upgrading from 1.x

1. Update Node.js to 22.1 or newer.
2. Add `http://127.0.0.1:8888/callback` as redirect URI in the Spotify dashboard. `localhost` is no longer allowed.
3. Run `npm start` and log in once.
4. Your client ID stays in `.env`. All other settings are now in `config.json`, so copy your `PORT` and `OUTPUT_FILE` there if you changed them.
5. Remove everything except `SPOTIFY_CLIENT_ID` from `.env`, and delete `token/refresh_token.txt`.

The text file is now emptied when nothing is playing. Before, it kept the last track.

## Development

`npm test` runs all tests. The code has no dependencies.

If you publish something based on this project, note Spotify's [design guidelines](https://developer.spotify.com/documentation/design), for example on using the Spotify logo.

Pull requests are welcome: fork the repository, create a branch, run `npm test` and open a pull request.

## License

[MIT](LICENSE.md)
