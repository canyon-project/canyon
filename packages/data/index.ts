import * as libCoverage from "@vitest/istanbul-lib-coverage";

const globalCoverageVar = {}

const otherCoverageMap = {}

const map = libCoverage.createCoverageMap(globalCoverageVar);
const summary = libCoverage.createCoverageSummary();

// merge another coverage map into the one we created
map.merge(otherCoverageMap);

// inspect and summarize all file coverage objects in the map
for (const f of map.files()) {
    const fc = map.fileCoverageFor(f);
    summary.merge(fc.toSummary());
}

console.log("Global summary", summary);