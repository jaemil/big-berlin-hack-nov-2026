# Alameda house: photo attribution

Zip-NeRF alameda scene, (c) Google, CC-BY 4.0 (Barron et al. 2023), via smerf-3d.github.io

- Source: the undistorted Zip-NeRF capture
  `https://storage.googleapis.com/gresearch/refraw360/zipnerf-undistorted/alameda.zip`,
  files `alameda/images_2/indoor_DSC<number>.JPG` (1394×793).
- License: Creative Commons Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/).
  The SMERF project page (https://smerf-3d.github.io/) says: "Both datasets and checkpoints
  are released under CC-BY 4.0 license."
- Paper: Jonathan T. Barron, Ben Mildenhall, Dor Verbin, Pratul P. Srinivasan, Peter Hedman.
  "Zip-NeRF: Anti-Aliased Grid-Based Neural Radiance Fields." ICCV 2023.

## Changes made

- `frames/`: 64 of the 1,734 photos, from the stretch DSC07061–DSC07962 (kitchen, family room,
  backyard, patio, rear facade). Close-ups DSC07490–DSC07535 were left out. The frames are
  evenly spaced in capture order, resized from 1394×793 to 1280×728, and saved as JPEG
  (quality 82). The file names keep the original DSC numbers.
- `world-*.spz`: a 3D Gaussian-splat world that World Labs Atlas reconstructed from these
  64 frames. It is a derivative of the photos and is shared under the same CC-BY 4.0 terms,
  with this attribution.
