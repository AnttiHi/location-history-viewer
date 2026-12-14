# Location History Viewer

Visualize your location history in your browser. Supports exports from Google Fit, Google Maps Timeline, Strava and Garmin.

## Getting started

Open **https://anttihi.github.io/location-history-viewer/** on a computer or a phone.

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

The `.json` files hold less accurate location history from a phone, which is kept apart from activities. To switch between the two, open the settings icon and use "Location history".

## Your location

If you allow the browser to use your location, the map shows it as a blue dot, with a circle for how accurate it is. The button next to the settings icon centres the map on it. The location is not saved or sent anywhere.

## Low performance mode

To run on machines with a weak GPU or little RAM, the map draws at most 200,000 points by default. Larger histories are thinned evenly, so the whole time range stays visible with less detail. To draw every point, open the settings icon and turn off "Low performance mode".

Zooming in shows every point of the visible area, once it has at most 200,000 of them.

## Background map

The background map comes from [Mapbox](https://www.mapbox.com). It can see which areas of the map are viewed, but not your points.

To run your own copy, rename "web/.env.example" to "web/.env.local" and add a Mapbox token. Without one, the points are shown without a background map.