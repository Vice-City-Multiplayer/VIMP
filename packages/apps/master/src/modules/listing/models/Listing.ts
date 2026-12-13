import { BaseModel } from '@pollium/readable/database/models';
import { Column, Entity, Index } from 'typeorm';

@Entity()
export default class Listing extends BaseModel{
    @Index({ unique: true })
    @Column()
    address!: string;

    @Index()
    @Column()
    host!: string;

    @Column()
    name!: string;

    @Column({ default: '' })
    desc!: string;

    @Column('integer')
    players!: number;

    @Column('integer')
    max!: number;

    @Column()
    version!: string;

    @Column()
    locked!: boolean;

    @Index()
    @Column()
    seenAt!: Date;
}
