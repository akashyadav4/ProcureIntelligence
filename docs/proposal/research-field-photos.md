# Field photos in research briefs

Status: future idea. Build order: 9, after the [deep research brief](deep-research-brief.md). Rough size: small.

## What it does

Photos taken on a mission become items a research brief can cite. The date and position are read from the photo when
present. The brief describes a photo only in the uploader's words: the model is never sent the picture. Only the
uploader's team sees the photo.

## Who uses it

World Bank staff on mission.

## What PRISM has today

- `procintel.intake.media`: photos and videos attached to a project or package, with a caption and uploader.
- `procintel.intake.media_evidence`: captioned media can already be cited in answers, using the uploader's words.

## What is missing

- Reading date and GPS position from the photo.
- Team-only visibility.
- Including photos in a research brief.

## Data and layer

Files in blob storage; records in the app store.
