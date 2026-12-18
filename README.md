# An Interactive Research Atlas for RL4ED

A web-based, space-themed interactive research atlas containing 88 research papers on reinforcement learning for education (RL4ED) from 1960 to 2026. Browse papers by year through a planetary timeline, explore different research themes in a 3D galaxy, or just search and read papers like you would in a normal database.

[Tech Stack](screenshots/TECH_STACK.md)

![Timeline](screenshots/timeline.png)

![Thematic graph t](screenshots/themes.png)

## Local setup

```sh
npm ci
npm run build:pages
npm run preview:pages
```

## Acknowledgements

I got the literature review and synthesis with the help of ChatGPT and [K-Dense’s `literature-review` skill](https://github.com/K-Dense-AI/scientific-agent-skills/tree/main/skills/literature-review). For this reason, the resulting content may contain inaccuracies, so I encourage readers to consult the original publications to verify the information.

For the spacecraft and satellite designs, I adapted models of the [Space Shuttle](https://science.nasa.gov/3d-resources/space-shuttle-d/) from NASA's Johnson Space Center and [Juno](https://science.nasa.gov/resource/juno-3d-model/) from NASA's Visualization Technology Applications and Development team.
