# Google Fit History Viewer

See your walks, runs, rides and location history on one map. It reads the files that Google Fit, Google Maps Timeline, Strava and Garmin let you export. Everything happens in the browser: your files are not uploaded anywhere.

## Getting started

- Install [Node.js](https://nodejs.org) 22
- Open a terminal in the "web" folder and run `npm install`
- Run `npm start`, and open http://localhost:5173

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

## Opening on a phone

Run `npm run start:phone` in the "web" folder and open `http://<computer's IP address>:5174`, with the address the computer has in the same network or in a VPN such as Tailscale. If it does not load, check that the computer's firewall allows port 5174 on private networks.

Others in those networks can open the app too, but not see your points, which stay in the browser that imported them.

## Your location

If you allow the browser to use your location, the map shows it as a blue dot, with a circle for how accurate it is. The button next to the settings icon centres the map on it. The location is not saved or sent anywhere.

Browsers only share the location with `localhost` and `https` addresses, so this does not work on a phone with the address above.

## Low performance mode

To run on machines with a weak GPU or little RAM, the map draws at most 200,000 points by default. Larger histories are thinned evenly, so the whole time range stays visible with less detail. To draw every point, open the settings icon and turn off "Low performance mode".

Zooming in shows every point of the visible area, once it has at most 200,000 of them.

## Background map

The background map comes from [OpenFreeMap](https://openfreemap.org), which needs no account or token. It can see which areas of the map are viewed, but not your points.

## Moving from the Docker version

Earlier versions ran in Docker and kept the points in a database. Those are not moved automatically: import the original files from your "data" folder instead. The last Docker version has the tag `docker-version`.

## Development

Run these in the "web" folder:

- `npm test` runs the tests
- `npm run lint` checks the code
- `npm run build` writes the finished site to "web/dist"
