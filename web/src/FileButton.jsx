import React, { useRef } from "react";

// A button that lets the user pick files.
export default function FileButton({ className, disabled = false, onPick, children }) {
    const input = useRef(null);

    const handleChange = (e) => {
        const files = [...e.target.files];
        // Lets the same file be picked again.
        e.target.value = "";
        if (files.length > 0) onPick(files);
    };

    return (
        <>
            <input ref={input} type="file" multiple hidden aria-label="Files to import" onChange={handleChange} />
            <button type="button" className={className} disabled={disabled} onClick={() => input.current.click()}>{children}</button>
        </>
    );
}
