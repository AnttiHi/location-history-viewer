- Install [Docker](https://www.docker.com/)
- [Download](https://takeout.google.com) Google Fit history (only select Fit -> Activities)
- Create a folder called "data" and move your takeout zip files there. Any number of supported files is accepted, with any names
- Rename ".env.example" into ".env"
- Open a terminal in this folder and run `docker compose up --build`
- Wait for all the containers to load. This might take a while, especially with a large dataset
- After all the containers have loaded, open http://localhost:3000/ to visualize your Google Fit history
- To add more data later, put the new files in the "data" folder and run `docker compose up --build` again. Files already loaded are skipped, and overlapping exports do not create duplicate points

## Opening on a phone

Connect the phone to the same network as the computer running the containers and open `https://<computer's IP address>:3443`. The browser warns about the certificate, since it is made on your computer and not by a known authority. Choose to continue to the page. If it does not load, check that the computer's firewall allows port 3443 on private networks.

The API has no login, so anyone who can reach port 3001 or 3443 can read your location history. Do not open these ports to the internet.

## Your location

If you allow the browser to use your location, the map shows it as a blue dot, with a circle for how accurate it is. The button next to the settings icon centres the map on it. The location stays in the browser and is not sent to the API or saved.

Browsers only share the location with `http://localhost:3000` and the `https` address above, not with `http://<computer's IP address>:3000`.

## Supported files

Files are read directly inside the "data" folder, not from its subfolders. Each format below can be placed there on its own, gzipped (such as `ride.fit.gz`), or inside a .zip file:

- `.tcx` activities
- `.gpx` tracks
- `.fit` activities
- `.kml` files with `gx:Track` elements or timestamped points. Plain lines have no time for each point, so they are not read
- `.json` location data: Location History `Records.json`, phone Timeline export `Timeline.json` and Google Fit "All Data" location samples

## Data sources

Points are stored in the same table with a `source` that follows from the file format:

- `activity`: `.tcx`, `.gpx`, `.fit` and `.kml` files
- `location_history`: `.json` files, which hold lower accuracy location data from a phone

The map shows `activity` points by default. To show `location_history` points instead, open the settings icon and turn on "Location history". The API returns `activity` points by default, and `/locations`, `/locations/count`, `/locations/types` and `/timestamps` accept `?source=location_history` for the rest.

## Low performance mode

To run on machines with a weak GPU or little RAM, the map loads at most 200,000 points by default. Larger histories are thinned evenly, so the whole time range stays visible with less detail. To load every point, open the settings icon and turn off "Low performance mode".

To see every point of a smaller area without turning the mode off, zoom in and press "Load full detail here". An area can have at most 200,000 points, and loading another area replaces the previous one.

The API returns all points unless `/locations` and `/locations/count` are given a limit, such as `?max_points=200000`. Both also accept an area as `minLng`, `minLat`, `maxLng` and `maxLat`.

## Version that runs in the browser

A version without Docker is being built. It reads the same files as the Docker version, listed in [Supported files](#supported-files), and saves the points in the browser, so they are still on the map at the next visit. To try it, install [Node.js](https://nodejs.org) 22 and run this in the "web" folder:

- `npm install`
- `npm run start:browser`, then open http://localhost:5173

The start screen tells how to get your files from Google, Strava and Garmin, and has an example to try without any. The map is shown once there is something on it, and opens at your latest activity.

To open it on a phone, run `npm run start:phone` instead and open `http://<computer's IP address>:5174`, with the address the computer has in the same network or in a VPN such as Tailscale. This lets others in those networks open the app too, but not see your points, which stay in the browser that imported them. Browsers do not share the phone's location with this address, as it is not `https`.

Files that were already imported are skipped, also inside zips, so a newer export only adds what is new. "Your data" in the settings shows what is saved and deletes it.

Keep your export files. The points are saved for one browser and one address, and are lost if the browser's data is cleared. The browser may also remove them if the device runs low on space.

## Background map

The background map comes from [OpenFreeMap](https://openfreemap.org), which needs no account or token. It can see which areas of the map are viewed, but not your points.
