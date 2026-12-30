import { attribute, varying } from 'three/tsl'

// A per-building or per-object value, handed to every pixel exactly as stored. A plain attribute() is
// blended across each triangle, and some graphics cards (NVIDIA) round that blend a little differently
// at every pixel. Harmless for a colour, but the random hashes turn the tiniest difference into a
// different answer: windows went half lit, half dark, and flickered as the camera moved.
// 'either': all three corners hold the same value, and older phones refuse to build it any other way.
export const flatAttribute = (name, type) => varying(attribute(name, type)).setInterpolation('flat', 'either')
