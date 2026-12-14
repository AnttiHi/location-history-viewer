import { describeFailure, describeImport } from './importMessages';

const result = { added: 0, found: 0, read: 0, broken: 0, alreadyImported: 0 };

test.each([
    [{ added: 1, read: 1, broken: 1 }, 'a.zip', /^Added 1 point\. 1 file was broken and skipped\.$/],
    [{ found: 3, read: 1 }, 'a.zip', /^Everything in these files was already here\.$/],
    [{ alreadyImported: 9, broken: 2 }, 'a.zip', /already here\. 2 files were broken and skipped\.$/],
    [{ read: 1 }, 'a.tcx', /Indoor workouts have none\.$/],
    [{ broken: 1 }, 'a.zip', /damaged or not fully downloaded/],
    [{}, 'takeout.tgz', /with \.zip as the file type/],
    [{}, 'takeout.zip', /with Fit selected/],
    [{}, 'location-history.json', /iPhone are not supported/],
    [{}, 'photo.jpg', /This kind of file cannot be read/],
])('%j in %s', (changes, name, message) => {
    expect(describeImport({ ...result, ...changes }, [{ name }])).toMatch(message);
});

test.each([
    ['QuotaExceededError', /not enough storage space/],
    ['VersionError', /Reload it/],
    ['Error', /The import failed/],
])('a failure with %s', (name, message) => {
    expect(describeFailure({ name })).toMatch(message);
});
