import { useCallback, useEffect, useRef, useState } from "react";
import { importFiles } from "./data";
import { describeFailure, describeImport } from "./utils/functions/importMessages";

// Runs imports, and says how they go: progress is null when none is running. newSources are those that
// the last one added points to. onImported gets the result when there are new points,
// and the import counts as running until it is done.
// An import that has already been made can be given as initialResult, to show how it went.
export default function useImport({ onImported, initialResult = null }) {
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState(() => (initialResult ? describeImport(initialResult) : ""));
    const [newSources, setNewSources] = useState(initialResult?.sources ?? []);
    const controller = useRef(null);

    useEffect(() => () => controller.current?.abort(), []);

    const dismiss = useCallback(() => {
        setMessage("");
        setNewSources([]);
    }, []);

    const start = async (files) => {
        const { signal } = (controller.current = new AbortController());
        dismiss();
        setProgress({ stage: "reading", done: 0, points: 0 });
        try {
            const result = await importFiles({ files, onProgress: setProgress, signal });
            if (result.added > 0) {
                await onImported(result);
                setNewSources(result.sources);
            }
            setMessage(describeImport(result, files));
        } catch (error) {
            if (signal.aborted) {
                setMessage("Import cancelled");
            } else {
                console.error(error);
                setMessage(describeFailure(error));
            }
        }
        setProgress(null);
    };

    const cancel = () => controller.current?.abort();

    return { progress, message, newSources, start, cancel, dismiss };
}
