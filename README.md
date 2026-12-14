# Google Fit History Viewer

See your walks, runs, rides and location history on one map. It reads the files that Google Fit, Google Maps Timeline, Strava and Garmin let you export. Everything happens in the browser: your files are not uploaded anywhere.

## Getting started

Open **https://anttihi.github.io/google-fit-history-viewer/** on a computer or a phone. There is nothing to install.

The start screen tells how to get your files, and has an example to try without any. The map opens at your latest activity.

To add more data later, press "Import files" on the map. Files that were already imported are skipped, also inside zips, so a newer export only adds what is new.

## Your data

The points are saved in the browser, so they are still there at the next visit. "Your data" in the settings shows what is saved, and deletes it.

Keep your export files. The points are saved for one browser and one address, and are lost if the browser's data is cleared. The browser may also remove them if the device runs low on space.

## Supported files

Each of these can be imported on its own, gzipped (such as `ride.fit.gz`), or inside a .zip file:

- `.tcx` activities
- `.gpx` tracks
- `.fit` activities
- `.kml` files with `gx:Track` elements or timestamped points. Plain lines have no time for each point, so they are not read
- `.json` location data: Location History `Records.json`, `Timeline.json` from an Android phone and Google Fit "All Data" location samples

Activities without a route are left out, as there is nothing to show on the map.

The `.json` files hold less accurate location history from a phone, which is kept apart from activities. To switch between the two, open the settings icon and use "Location history".

## Your location

If you allow the browser to use your location, the map shows it as a blue dot, with a circle for how accurate it is. The button next to the settings icon centres the map on it. The location is not saved or sent anywhere.

## Low performance mode

To run on machines with a weak GPU or little RAM, the map draws at most 200,000 points by default. Larger histories are thinned evenly, so the whole time range stays visible with less detail. To draw every point, open the settings icon and turn off "Low performance mode".

Zooming in shows every point of the visible area, once it has at most 200,000 of them.

## Background map

The background map comes from [OpenFreeMap](https://openfreemap.org), which needs no account or token. It can see which areas of the map are viewed, but not your points.

## Moving from the Docker version

Earlier versions ran in Docker and kept the points in a database. Those are not moved automatically: import the original files from your "data" folder instead. The last Docker version has the tag `docker-version`.

## Development

Install [Node.js](https://nodejs.org) 22, and run these in the "web" folder:

- `npm install` gets the packages
- `npm start` opens the app at http://localhost:5173
- `npm run start:phone` lets a phone open it at `http://<computer's IP address>:5174`, in the same network or in a VPN such as Tailscale. Browsers do not share the phone's location with this address, as it is not `https`
- `npm test` runs the tests
- `npm run lint` checks the code
- `npm run build` writes the finished site to "web/dist"

Each push to `main` is checked and then published on GitHub Pages. For this, choose "GitHub Actions" as the source under Settings > Pages of the repository.

The built site has rules that only let it connect to itself and to the map source. To use another map source, change its address in both `src/mapStyles.js` and `vite.config.js`, and on the privacy page.
