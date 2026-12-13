import { ServerRow } from '@vodka-mp/contracts/browse/domain';
import { browseRoutes } from '@vodka-mp/contracts/browse/routes';
import { savedRoutes } from '@vodka-mp/contracts/saved/routes';
import { Button } from '@heroui/react';
import { useMutation } from '@pollium/readable-react/query/useMutation';
import { Star } from 'lucide-react';

interface FavoriteButtonProps{
    server: ServerRow;
}

const FavoriteButton = ({ server }: FavoriteButtonProps) => {
    const favorite = useMutation(savedRoutes.favorite, { invalidates: [browseRoutes.list] });
    const label = server.favorite ? `Remove ${server.name} from saved` : `Save ${server.name}`;

    return (
        <Button
            isIconOnly
            size='sm'
            variant='ghost'
            aria-label={label}
            aria-pressed={server.favorite}
            isDisabled={favorite.loading}
            onPress={() => { void favorite.run({ body: { address: server.address, favorite: !server.favorite } }); }}
        >
            <Star aria-hidden='true' className={server.favorite ? 'size-4 fill-current text-ember' : 'size-4 text-muted'} />
        </Button>
    );
};

export default FavoriteButton;
