import { plural } from "./plural";

const FAILURES = {
    QuotaExceededError: "There is not enough storage space, so nothing was added. Free up space on this device and try again.",
    WorkerStartError: "The import could not start. Reload the page. If that does not help, an ad blocker may be stopping it.",
    VersionError: "This page is out of date. Reload it and try again.",
};

export const describeFailure = (error) => (
    FAILURES[error.name] ?? "The import failed, so nothing was added. The files may be too large for this device."
);

// Nothing in the files was of a known kind, so this guesses why from their names.
function describeUnknown(files) {
    const has = (ending) => files.some(({ name }) => ending.test(name));
    if (has(/\.(tgz|tar|tar\.gz|rar|7z)$/i)) {
        return "This kind of archive cannot be opened. If it is from Google Takeout, make a new export with .zip as the file type.";
    }
    if (has(/\.zip$/i)) {
        return "This zip has no activities or location history. If it is from Google Takeout, make a new export with Fit selected.";
    }
    if (has(/\.json(\.gz)?$/i)) {
        return "This file has no location history that can be read. Timeline files from an iPhone are not supported yet.";
    }
    return "This kind of file cannot be read. Choose a .zip, .tcx, .gpx, .fit, .kml or .json file.";
}

// Says how an import of the given files went.
export function describeImport({ added, found, read, broken, alreadyImported }, files = []) {
    const skipped = broken > 0 ? ` ${plural(broken, "file was", "files were")} broken and skipped.` : "";
    if (added > 0) return `Added ${plural(added, "point", "points")}.${skipped}`;
    if (found > 0 || alreadyImported > 0) return `Everything in these files was already here.${skipped}`;
    if (read > 0) return `There is no route with times in these files, so there is nothing to show on the map. Indoor workouts have none.${skipped}`;
    if (broken > 0) return "These files could not be read. They may be damaged or not fully downloaded.";
    return describeUnknown(files);
}
