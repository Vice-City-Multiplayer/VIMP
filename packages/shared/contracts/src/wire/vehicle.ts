import { tags } from 'typia';

export const LIGHT_HEAD = 1;
export const LIGHT_HIGH = 2;
export const LIGHT_LEFT = 4;
export const LIGHT_RIGHT = 8;
export const LIGHT_BRAKE = 16;
export const LIGHT_REVERSE = 32;
export const LIGHT_SIREN = 64;
export const PLATE_LENGTH = 8;

export type Palette = number & tags.Type<'uint32'> & tags.Maximum<255>;
export type Rgb = string & tags.Pattern<'^[0-9a-fA-F]{6}$'>;
export type Mask8 = number & tags.Type<'uint32'> & tags.Maximum<255>;
export type Mask16 = number & tags.Type<'uint32'> & tags.Maximum<65535>;
export type LightMask = number & tags.Type<'uint32'> & tags.Maximum<127>;
export type Permille = number & tags.Minimum<0> & tags.Maximum<1000>;
export type Steer = number & tags.Minimum<-1> & tags.Maximum<1>;
export type WheelSpeed = number & tags.Minimum<-300> & tags.Maximum<300>;
export type PlateText = string & tags.MaxLength<8> & tags.Pattern<'^[ -~]*$'>;

export interface VehicleExtras{
    c?: [Palette, Palette];
    k?: [Rgb, Rgb];
    l?: LightMask;
    d?: Mask8;
    db?: Mask8;
    wn?: Mask8;
    ty?: Mask16;
    bh?: Permille;
    eh?: Permille;
    e?: boolean;
    sa?: Steer;
    ws?: WheelSpeed;
    hb?: boolean;
    hn?: boolean;
    pl?: PlateText;
    lv?: Palette;
    ex?: Mask16;
}

export interface VehicleSetAction extends VehicleExtras{
    a: 'vehicleset';
    fix?: boolean;
}
