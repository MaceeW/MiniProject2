# Oceanus Music Network

An interactive liner-notes and influence explorer for the Oceanus music dataset. The project traces collaborations, stylistic lineage, and the rise of Sailor Shift across 2010–2040.

## Live Demo

https://maceew.github.io/MiniProject2/

## Project Overview

Oceanus Music Network presents a fictional or dataset-defined music ecosystem as an explorable network and timeline. It brings together artists, works, credits, influence relationships, group memberships, and yearly activity in a three-part interface:

- **Timeline & Diffusion:** Explore works and activity over time, including a brushable timeline and yearly career trajectories.
- **Ego Network:** Center the graph on an artist to inspect collaborators and influences.
- **Artist Career Comparison:** Compare artist careers using career-length and work-output metrics.

## Dataset

The project loads six JSON files from `data/`:

| File | Purpose |
| --- | --- |
| `works.json` | Music works and associated metadata |
| `artists.json` | Artist records |
| `credits.json` | Work-credit relationships |
| `influence.json` | Influence relationships |
| `members.json` | Artist/group membership records |
| `yearly.json` | Year-by-year artist activity |

The portfolio summarizes the dataset as **3,644 works and 6,546 links**.

## Features

- Timeline and diffusion view spanning 2010–2040
- Brushable timeline controls
- Artist ego network with collaboration and influence modes
- Click-to-inspect and double-click-to-center network interactions
- Career comparison and sparkline charts
- Selected-artist timeline strip

## Technologies

- HTML5
- CSS
- JavaScript
- D3.js v7
- SVG


## Author

Macee Weisenburger
