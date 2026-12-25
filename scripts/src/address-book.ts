import { SIDEWALK_WIDTH, type Point } from '@deliveras/shared';

/** A doorway that a POI or a house-number plate can be attached to. */
/** The zone centre sits this far from the door: just off the kerb. */
export const ZONE_FROM_DOOR = SIDEWALK_WIDTH + 1.4;

export interface Address {
  streetKey: string;
  number: number;
  door: Point;
  /** Unit vector from the building towards the street. */
  normal: Point;
}

/** Address lookup by street + number, with helpful errors for hand-written POIs. */
export class AddressBook {
  private readonly byStreet = new Map<string, Map<number, Address>>();

  add(address: Address): void {
    const street = this.byStreet.get(address.streetKey) ?? new Map<number, Address>();
    street.set(address.number, address);
    this.byStreet.set(address.streetKey, street);
  }

  get(streetKey: string, number: number): Address {
    const street = this.byStreet.get(streetKey);
    if (!street) {
      throw new Error(`Unknown street "${streetKey}". Known: ${[...this.byStreet.keys()].join(', ')}`);
    }
    const address = street.get(number);
    if (!address) {
      const closest = [...street.keys()].sort((a, b) => Math.abs(a - number) - Math.abs(b - number)).slice(0, 6);
      throw new Error(`No number ${number} on "${streetKey}". Closest: ${closest.join(', ')}`);
    }
    return address;
  }

  all(): Address[] {
    return [...this.byStreet.values()].flatMap((street) => [...street.values()]);
  }
}
