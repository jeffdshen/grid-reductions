import { getBoundary } from '../../src/transform/gridUtils';
import { Direction } from '../../src/types/direction';
import { Location } from '../../src/types/location';
import { Side } from '../../src/types/side';

const { NORTH, SOUTH, EAST, WEST } = Direction;

describe('getBoundary', () => {
  it('walks the rectangle clockwise from the start side', () => {
    const expected = [
      new Side(-1, 3, NORTH),
      new Side(0, 3, NORTH),
      new Side(0, 3, EAST),
      new Side(0, 4, EAST),
      new Side(0, 5, EAST),
      new Side(0, 5, SOUTH),
      new Side(-1, 5, SOUTH),
      new Side(-1, 5, WEST),
      new Side(-1, 4, WEST),
      new Side(-1, 3, WEST),
    ];
    expect(getBoundary(new Side(-1, 3, NORTH), new Location(0, 5))).toEqual(expected);
  });
});
