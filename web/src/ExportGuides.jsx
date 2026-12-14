import React from "react";

const Link = ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

const GUIDES = [
    {
        name: "Google Fit",
        steps: [
            <>Open <Link href="https://takeout.google.com">Google Takeout</Link>, on a computer if you can, and sign in.</>,
            <>Deselect everything except <b>Fit</b>, then press <b>Next step</b>.</>,
            <>Keep <b>.zip</b> as the file type and press <b>Create export</b>.</>,
            <>Google emails you a link when the export is ready. Download the zip and choose it here.</>,
        ],
    },
    {
        name: "Google Maps Timeline",
        steps: [
            <>On your Android phone, open <b>Settings</b>, then <b>Location</b>, <b>Location services</b> and <b>Timeline</b>. The names can differ a little between phones.</>,
            <>Press <b>Export Timeline data</b> and save the file.</>,
            <>Choose the saved <b>Timeline.json</b> here.</>,
        ],
        note: "Timeline files from an iPhone cannot be read yet.",
    },
    {
        name: "Strava",
        steps: [
            <>Open <Link href="https://www.strava.com/account">your Strava account settings</Link> in a browser, not in the app.</>,
            <>Under <b>Download your account</b>, press <b>Get started</b>.</>,
            <>Press <b>Request download</b>. Ignore anything on that page about deleting your account.</>,
            <>Strava emails you a link, which may take a few hours. Download the zip and choose it here.</>,
        ],
    },
    {
        name: "Garmin",
        steps: [
            <>Open <Link href="https://www.garmin.com/account/datamanagement/exportdata">Garmin&apos;s data export page</Link> and sign in.</>,
            <>Request an export of your data.</>,
            <>Garmin emails you a link when it is ready. Download the zip and choose it here.</>,
        ],
    },
];

// How to get the files from each service.
export default function ExportGuides() {
    return (
        <section className="export-guides" aria-labelledby="export-guides-title">
            <h2 id="export-guides-title">How to get your files</h2>
            {GUIDES.map(({ name, steps, note }) => (
                <details key={name} name="export-guide">
                    <summary>{name}</summary>
                    <ol>{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
                    {note && <p>{note}</p>}
                </details>
            ))}
        </section>
    );
}
