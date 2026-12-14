import { Suspense, lazy } from "react";
import './App.css';
import LocalApp from "./LocalApp";
import { isLocal } from "./data";

// Loaded when it is needed, as the map libraries are large.
const MapComponent = lazy(() => import("./MapComponent"));

function App() {
  const renderMap = (props) => (
    <div className="App">
      <header className="App-header">
        <MapComponent {...props} />
      </header>
    </div>
  );

  return (
    <Suspense fallback={<div className="app-loading" />}>
      {isLocal ? <LocalApp renderMap={renderMap} /> : renderMap()}
    </Suspense>
  );
}

export default App;
