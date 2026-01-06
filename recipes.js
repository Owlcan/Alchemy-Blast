const recipes = [
    {
        id: 'vanilla-ice-cream',
        name: 'Vanilla Ice Cream',
        ingredients: ['cream', 'white-sugar', 'egg', 'vanilla'], // Fixed sugar ID to match ingredients.js
        exoticIngredient: null,
        result: {
            name: 'Vanilla Ice Cream',
            description: 'The tried and true classic. Almost no one can mess this up- delicious even when it turns to soup!',
            effects: 'Restores 6HP, 8 if savored during a short rest.',
            image: 'assets/images/VanillaIceCreamSMALL.webp',
            craftedImage: 'assets/images/VanillaIceCream.webp',  // Removed TINY
            size: {
                width: 128,
                height: 128
            }
        }
    },
    {
        id: 'lovely-vanilla-ice-cream',
        name: 'Lovely Vanilla Ice Cream',
        ingredients: ['cream', 'white-sugar', 'egg', 'vanilla'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Lovely Vanilla Ice Cream',
            description: 'Who would have thought you could infuse love in something firming up in the fridge?! Delightfully creamy and airy, whipped to perfection and chilled patiently- this is the real deal.',
            effects: 'Grants an Inspiration point that may be used whenever the player desires. Fully heals HP and restores all spell slots lower than 4th.',
            image: 'assets/images/Lovely Vanilla Ice Cream.webp',
            craftedImage: 'assets/images/Lovely Vanilla Ice Cream.webp',
            category: ['food', 'legendary']  // Added category array to ensure it appears in crafted items
        }
    },
    {
        id: 'azure-ice-cream',
        name: 'Azure Harvest Blue Moon Ice Cream',
        ingredients: ['azure-cream', 'star-sugar', 'lunar-egg', 'starsoaked-vanilla'],
        exoticIngredient: 'night-sky',
        result: {
            name: 'Azure Harvest Blue Moon Ice Cream',
            description: 'Some say they taste citrus, others swear there are hints of custard and aromatics- and yet still more profess their belief it tastes like the platonic ideal of blue children\'s modelling clay- all of them agree it is one of the best iced confections ever created.',
            effects: 'Resistance to fire for one dungeon or expedition. When consumed on expedition, you instantly succeed 2 of the required checks for completion. When consumed it restores 12HP and cures all non-magical diseases and afflictions.',
            image: 'assets/images/Azure Harvest Blue Moon Ice Cream.webp',
            craftedImage: 'assets/images/Azure Harvest Blue Moon Ice Cream.webp',
            category: ['food', 'legendary']  // Added category array to ensure it appears in crafted items
        }
    },
    {
        id: 'turbonado-sugar',
        name: 'Turbonado Sugar',
        ingredients: ['white-sugar'],
        exoticIngredient: 'flavor-matrix',
        result: {
            name: 'Turbonado Sugar',
            description: 'With the awesome gastronomic might of the flavor matrix, even plain white sugar can be elevated to godly tiers of taste sensation!',
            effects: 'A legendary catalyst that can dramatically enhance the potency of any recipe.',
            image: 'assets/images/TurbonadoSugar.webp'
        },
        validate: function(slots) {
            // Extensive debug logging
            console.group('Turbonado Sugar Recipe Validation');
            console.log('Slot Contents:', slots);
            console.log('Checking slot C:', slots.c?.id);
            console.log('Checking slot E:', slots.e?.id);
            console.log('Expected slot C: white-sugar'); // Updated to match ingredients.js
            console.log('Expected slot E: flavor-matrix');
            
            // Updated validation to use white-sugar
            const isValid = slots.c?.id === 'white-sugar' && slots.e?.id === 'flavor-matrix';
            
            console.log('Validation result:', isValid);
            console.groupEnd();
            
            return isValid;
        }
    },
    {
        id: 'butter',
        name: 'Butter',
        ingredients: ['cream', 'rock-salt'],
        exoticIngredient: null,
        validate: function(slots) {
            // Only cream and rock-salt, exactly 2 ingredients
            const slotArray = Object.values(slots).filter(slot => slot !== null);
            const hasRequiredIngredients = slotArray.some(slot => slot.id === 'cream') && 
                                         slotArray.some(slot => slot.id === 'rock-salt');
            return hasRequiredIngredients && slotArray.length === 2;
        },
        result: {
            name: 'Butter',
            description: 'A rich, creamy spread made from churned cream and salt. Essential for countless recipes.',
            effects: 'A basic but vital ingredient for many recipes.',
            image: 'assets/images/Butter.webp'
        }
    },
    {
        id: 'whipped-butter',
        name: 'Whipped White Butter',
        ingredients: ['cream', 'rock-salt'], // Updated to include ingredients
        exoticIngredient: null,
        validate: function(slots) {
            // Debug logging
            console.log('Validating Whipped Butter Recipe');
            console.log('Slot contents:', slots);
            
            // Count how many slots contain butter
            const butterCount = Object.values(slots)
                .filter(slot => slot && slot.id === 'butter')
                .length;
            
            console.log('Found butter in', butterCount, 'slots');
            
            // Need exactly 2 butter for whipped butter
            return butterCount === 2;
        },
        result: {
            name: 'Whipped White Butter',
            description: 'Light and airy butter whipped to perfection. Spreads like a dream.',
            effects: 'Can be used as a substitute for regular butter in most recipes, with enhanced results.',
            image: 'assets/images/Whipped White Butter.webp'
        }
    },
    {
        id: 'herb-butter',
        name: 'Herb Butter',
        ingredients: ['cream', 'rock-salt', 'savour-herb'], // Updated to include ingredients
        exoticIngredient: null,
        validate: function(slots) {
            // Debug logging
            console.log('Validating Herb Butter Recipe');
            console.log('Slot contents:', slots);
            
            // Check for cream, rock salt, and savour herb in any slots
            const hasIngredients = {
                cream: false,
                rockSalt: false,
                savourHerb: false
            };

            Object.values(slots).forEach(slot => {
                if (slot) {
                    if (slot.id === 'cream') hasIngredients.cream = true;
                    if (slot.id === 'rock-salt') hasIngredients.rockSalt = true;
                    if (slot.id === 'savour-herb') hasIngredients.savourHerb = true;
                }
            });

            // All ingredients must be present and must have exactly 3 ingredients
            const totalIngredients = Object.values(slots).filter(slot => slot !== null).length;
            const isValid = hasIngredients.cream && 
                          hasIngredients.rockSalt && 
                          hasIngredients.savourHerb &&
                          totalIngredients === 3;

            console.log('Herb Butter validation:', hasIngredients, 'Total ingredients:', totalIngredients);
            console.log('Recipe is valid:', isValid);
            
            return isValid;
        },
        result: {
            name: 'Herb Butter',
            description: 'Delicious and flavorful, with hints of savory rosemary and garlic common to savourherb.',
            effects: 'Enhances the savory aspects of any dish it\'s used in.',
            image: 'assets/images/Herb Butter.webp'
        }
    },
    {
        id: 'magibutter',
        name: 'Magibutter',
        ingredients: ['cream', 'rock-salt'],
        exoticIngredient: 'tastetanium-crystal',
        validate: function(slots) {
            // Need cream, rock-salt, and tastetanium-crystal in exotic slot
            const hasBasicIngredients = Object.values(slots)
                .filter(slot => slot !== null)
                .some(slot => slot.id === 'cream') &&
                Object.values(slots)
                .filter(slot => slot !== null)
                .some(slot => slot.id === 'rock-salt');
            const hasExotic = slots.e?.id === 'tastetanium-crystal';
            return hasBasicIngredients && hasExotic;
        },
        result: {
            name: 'Magibutter',
            description: 'This incredibutter brings all of the flavor and joy of butter, with all of the protein and vitamins and minerals, but somehow no calories! Whoa!',
            effects: 'A magical butter substitute that provides all the benefits with none of the drawbacks.',
            image: 'assets/images/Magibutter.webp'
        }
    },
    {
        id: 'plastic-sheeting',
        name: 'Plastic Sheeting',
        ingredients: ['plasticizer', 'petrodistillate'],
        exoticIngredient: null,
        validate: function(slots) {
            // Need exactly plasticizer and petrodistillate
            const ingredients = Object.values(slots)
                .filter(slot => slot !== null)
                .map(slot => slot.id);
            
            const hasPlasticizer = ingredients.includes('plasticizer');
            const hasPetrodistillate = ingredients.includes('petrodistillate');
            const hasExactly2Ingredients = ingredients.length === 2;
            
            return hasPlasticizer && hasPetrodistillate && hasExactly2Ingredients;
        },
        result: {
            name: 'Plastic Sheeting',
            description: 'A thin yet durable layer of plastic engineered for protective coverings, waterproofing, and precise industrial applications.',
            effects: 'Can be used in crafting to create waterproof items and containers.',
            category: ['crafted', 'textile'],
            image: 'assets/images/Plastic Sheeting.webp',
            craftedImage: 'assets/images/Plastic Sheeting.webp' // Removed TINY
        }
    },
    {
        id: 'crafted-adhesive',
        name: 'Adhesive',
        ingredients: ['barkgum', 'plasticizer', 'solvent'],
        exoticIngredient: null,
        validate: function(slots) {
            // Need exactly barkgum, plasticizer, and solvent
            const ingredients = Object.values(slots)
                .filter(slot => slot !== null)
                .map(slot => slot.id);
            
            const hasBarkgum = ingredients.includes('barkgum');
            const hasPlasticizer = ingredients.includes('plasticizer');
            const hasSolvent = ingredients.includes('solvent');
            const hasExactly3Ingredients = ingredients.length === 3;
            
            return hasBarkgum && hasPlasticizer && hasSolvent && hasExactly3Ingredients;
        },
        result: {
            name: 'Adhesive',
            description: 'A highly effective, sticky substance with powerful bonding properties, ideal for uniting disparate materials into one cohesive whole.',
            effects: 'Used in crafting to bind materials together.',
            category: ['crafted', 'essence'],
            image: 'assets/images/Adhesive.webp',
            craftedImage: 'assets/images/Adhesive.webp' // Removed TINY
        }
    },
    {
        id: 'diaper',
        name: 'Diaper',
        ingredients: ['plastic-sheeting', 'adhesive', 'cotton-fluff'],
        exoticIngredient: null,
        validate: function(slots) {
            // Need exactly plastic-sheeting, adhesive, and cotton-fluff
            const ingredients = Object.values(slots)
                .filter(slot => slot !== null)
                .map(slot => slot.id);
            
            const hasPlasticSheeting = ingredients.includes('plastic-sheeting');
            const hasAdhesive = ingredients.includes('adhesive');
            const hasCottonFluff = ingredients.includes('cotton-fluff');
            const hasExactly3Ingredients = ingredients.length === 3;
            const noExotic = !slots.e;
            
            return hasPlasticSheeting && hasAdhesive && hasCottonFluff && hasExactly3Ingredients && noExotic;
        },
        result: {
            name: 'Diaper',
            description: 'A durable plastic-backed marvel of engineering and magic! The ultimate in protection- you can\'t get any safer small clothes than these!',
            effects: 'Provides exceptional protection and comfort.',
            category: ['crafted', 'textile'],
            image: 'assets/images/diaper.webp',
            craftedImage: 'assets/images/diaper.webp' // Removed TINY
        }
    },
    {
        id: 'lovely-diaper',
        name: 'Lovely Diaper',
        ingredients: ['plastic-sheeting', 'adhesive', 'cotton-fluff'],
        exoticIngredient: 'touch-of-love',
        validate: function(slots) {
            // Need exactly plastic-sheeting, adhesive, cotton-fluff, and touch-of-love in exotic slot
            const ingredients = Object.values(slots)
                .filter(slot => slot !== null && slot.id !== 'touch-of-love')
                .map(slot => slot.id);
            
            const hasPlasticSheeting = ingredients.includes('plastic-sheeting');
            const hasAdhesive = ingredients.includes('adhesive');
            const hasCottonFluff = ingredients.includes('cotton-fluff');
            const hasExotic = slots.e && slots.e.id === 'touch-of-love';
            const hasExactly3RegularIngredients = ingredients.length === 3;
            
            return hasPlasticSheeting && hasAdhesive && hasCottonFluff && hasExotic && hasExactly3RegularIngredients;
        },
        result: {
            name: 'Lovely Diaper',
            description: 'D\'awwww! Isn\'t that sweet. I bet whoever receives this will know how much you want to keep them safe.',
            effects: 'Provides exceptional protection and comfort with an extra dose of love and care.',
            category: ['crafted', 'textile', 'legendary'],
            image: 'assets/images/lovely diaper.webp',
            craftedImage: 'assets/images/lovely diaper.webp' // Removed TINY
        }
    },
    {
        id: 'quiche',
        name: 'Quiche',
        ingredients: ['egg', 'cream', 'flour', 'herb-butter'],
        exoticIngredient: null,
        validate: function(slots) {
            // Need these 4 ingredients
            const ingredients = Object.values(slots)
                .filter(slot => slot !== null)
                .map(slot => slot.id);
            
            const hasEgg = ingredients.includes('egg');
            const hasCream = ingredients.includes('cream');
            const hasFlour = ingredients.includes('flour');
            const hasHerbButter = ingredients.includes('herb-butter');
            const hasExactly4Ingredients = ingredients.length === 4;
            
            return hasEgg && hasCream && hasFlour && hasHerbButter && hasExactly4Ingredients;
        },
        result: {
            name: 'Quiche',
            description: 'A savory tart filled with a rich blend of ingredients, offering a hearty, delectable treat with artisanal flair.',
            effects: 'Provides substantial nourishment and restores 10 hit points when consumed.',
            category: ['food', 'crafted'],
            image: 'assets/images/Quiche.webp',
            craftedImage: 'assets/images/Quiche.webp' // Removed TINY
        }
    },
    {
        id: 'bitter-balm',
        name: 'Bitter Balm',
        ingredients: ['liquid-pain', 'spring-water', 'vitalocanum'],
        exoticIngredient: null,
        result: {
            name: 'Bitter Balm',
            description: 'A bitter, volatile balm brewed from pain and vitality, best used with care.',
            effects: 'Grants resistance to necrotic damage for 1 minute. DC 12 CON save or take 1d4 acid damage backlash.',
            category: ['crafted', 'essence'],
            image: 'assets/images/healthpotion.webp',
            craftedImage: 'assets/images/healthpotion.webp'
        }
    },
    {
        id: 'health-potion',
        name: 'HP Pot',
        ingredients: ['robusca', 'vitalocanum', 'water'],
        exoticIngredient: null,
        result: {
            name: 'HP Pot',
            description: 'It restores health, you should know how this works. Restores 2d6 HP.',
            effects: 'Restores 2d6 HP.',
            category: ['crafted', 'essence'],
            image: 'assets/images/hppot.webp',
            craftedImage: 'assets/images/hppot.webp'
        }
    },
    {
        id: 'herbal-infusion',
        name: 'Herbal Infusion',
        ingredients: ['common-herb', 'water-essence'],
        exoticIngredient: null,
        result: {
            name: 'Herbal Infusion',
            description: 'A mild, travel-friendly infusion that steadies the stomach and wards off minor ailments.',
            effects: 'Advantage on saving throws against poison and disease for 1 hour.',
            category: ['food', 'crafted'],
            image: 'assets/images/herbal infusion.webp',
            craftedImage: 'assets/images/herbal infusion.webp'
        }
    },
    {
        id: 'morning-boost-pancake',
        name: 'Morning Boost Pancake',
        ingredients: ['egg', 'cream', 'flour'],
        exoticIngredient: null,
        result: {
            name: 'Morning Boost Pancake',
            description: 'A hearty breakfast staple with a little extra pep for the road ahead.',
            effects: 'Gain 1d6 temporary hit points and advantage on CON saving throws for 1 hour.',
            category: ['food', 'crafted'],
            image: 'assets/images/Morning Boost Pancake.webp',
            craftedImage: 'assets/images/Morning Boost Pancake.webp'
        }
    },
    {
        id: 'sweet-rejuvenation-porridge',
        name: 'Sweet Rejuvenation Porridge',
        ingredients: ['egg', 'birch-syrup', 'flour', 'sweetleaf'],
        exoticIngredient: null,
        result: {
            name: 'Sweet Rejuvenation Porridge',
            description: 'A hearty, sweet porridge that helps worn-down adventurers find their footing again.',
            effects: 'Reduce one level of exhaustion (if applicable) and gain 1d4 temporary hit points for 1 hour (once per long rest).',
            category: ['food', 'crafted'],
            image: 'assets/images/sweet rejuvenation porridge.webp',
            craftedImage: 'assets/images/sweet rejuvenation porridge.webp'
        }
    },
    {
        id: 'herbal-shield-stew',
        name: 'Herbal Shield Stew',
        ingredients: ['egg', 'cream', 'savour-herb', 'rock-salt'],
        exoticIngredient: null,
        result: {
            name: 'Herbal Shield Stew',
            description: 'A robust stew whose fragrant herbs seem to harden resolve into a shimmering ward.',
            effects: 'Gain +2 AC and 1d6 temporary hit points for 1 minute.',
            category: ['food', 'crafted'],
            image: 'assets/images/Herbal Shield Stew.webp',
            craftedImage: 'assets/images/Herbal Shield Stew.webp'
        }
    },
    {
        id: 'metallic-bonding-resin',
        name: 'Metallic Bonding Resin',
        ingredients: ['petrodistillate', 'plasticizer', 'solvent', 'adhesive'],
        exoticIngredient: null,
        result: {
            name: 'Metallic Bonding Resin',
            description: 'An advanced, enchanted resin used by artisans to fuse metal components into resilient wholes.',
            effects: 'A crafting reagent: enhances bonded nonmagical metal durability (table-use dependent).',
            category: ['crafted', 'essence'],
            image: 'assets/images/Metallic Bonding Resin.webp',
            craftedImage: 'assets/images/Metallic Bonding Resin.webp'
        }
    },
    {
        id: 'deduction-tonic',
        name: 'Deduction Tonic',
        ingredients: ['defractor-prism', 'jadicine', 'spring-water'],
        exoticIngredient: null,
        result: {
            name: 'Deduction Tonic',
            description: 'A peculiar tonic that sharpens pattern recognition and makes the mind feel wonderfully ordered.',
            effects: 'For 10 minutes: advantage on INT (Arcana) checks; once during that time, identify a nonmagical item\'s hidden properties as if using identify.',
            category: ['crafted', 'essence'],
            image: 'assets/images/Deduction Tonic.webp',
            craftedImage: 'assets/images/Deduction Tonic.webp'
        }
    },
    {
        id: 'honeyed-herbal-tonic',
        name: 'Honeyed Herbal Tonic',
        ingredients: ['wildflower-honey-cream', 'common-herb', 'spring-water'],
        exoticIngredient: null,
        result: {
            name: 'Honeyed Herbal Tonic',
            description: 'A soothing tonic with a honeyed finish, popular with rangers and herbalists.',
            effects: 'Restore 1d4 hit points and gain advantage on WIS (Nature) checks for 10 minutes.',
            category: ['food', 'crafted'],
            image: 'assets/images/Honeyed Herbal Tonic.webp',
            craftedImage: 'assets/images/Honeyed Herbal Tonic.webp'
        }
    },
    {
        id: 'bitter-sweet-draught',
        name: 'Bitter Sweet Draught',
        ingredients: ['liquid-pain', 'sweetleaf', 'spring-water'],
        exoticIngredient: null,
        result: {
            name: 'Bitter Sweet Draught',
            description: 'A daring brew that stings, then steadies—pain transmuted into a brief, protective vigor.',
            effects: 'Take 1d4 necrotic damage, then gain temporary hit points equal to the damage dealt for 1 minute.',
            category: ['crafted', 'essence'],
            image: 'assets/images/Bitter Sweet Draught.webp',
            craftedImage: 'assets/images/Bitter Sweet Draught.webp'
        }
    },
    {
        id: 'sweet-energy-elixir',
        name: 'Sweet Energy Elixir',
        ingredients: ['white-sugar', 'spring-water', 'cream', 'savour-herb'],
        exoticIngredient: null,
        result: {
            name: 'Sweet Energy Elixir',
            description: 'A brisk, sugary elixir with a savory edge—an alchemical "sprint" in a bottle.',
            effects: 'Gain 1d6 temporary hit points and advantage on DEX (Acrobatics) checks for 1 minute.',
            category: ['crafted', 'food'],
            image: 'assets/images/Sweet Energy Elixir.webp',
            craftedImage: 'assets/images/Sweet Energy Elixir.webp'
        }
    },
    {
        id: 'fritter-of-focus',
        name: 'Fritter of Focus',
        ingredients: ['egg', 'flour', 'savour-herb', 'sweetleaf'],
        exoticIngredient: null,
        result: {
            name: 'Fritter of Focus',
            description: 'A crisp, savory-sweet fritter that clears the fog and narrows the mind to the task at hand.',
            effects: 'For 10 minutes: advantage on INT (Investigation) checks; add +2 to one skill check of your choice during that duration.',
            category: ['food', 'crafted'],
            image: 'assets/images/Fritter of Focus.webp',
            craftedImage: 'assets/images/Fritter of Focus.webp'
        }
    },
    {
        id: 'refractive-elixir',
        name: 'Refractive Elixir',
        ingredients: ['defractor-prism', 'spring-water', 'common-herb'],
        exoticIngredient: null,
        result: {
            name: 'Refractive Elixir',
            description: 'A prismatic brew that briefly sharpens perception and reveals subtle magical traces.',
            effects: 'For 1 minute: limited truesight out to 10 feet; once during that time, identify the magical properties of a nonmagical object as if using identify.',
            category: ['crafted', 'essence'],
            image: 'assets/images/Refractive Elixir.webp',
            craftedImage: 'assets/images/Refractive Elixir.webp'
        }
    },
    {
        id: 'comforting-custard',
        name: 'Comforting Custard',
        ingredients: ['egg', 'cream', 'sweetleaf'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Comforting Custard',
            description: 'Rich, velvety custard that warms the spirit as much as it nourishes the body.',
            effects: 'During a short rest: restore 1d4 hit points; if a Hit Die is spent, regain +1 extra hit point.',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Comforting Custard.webp',
            craftedImage: 'assets/images/Comforting Custard.webp'
        }
    },
    {
        id: 'soothing-herb-biscuit',
        name: 'Soothing Herb Biscuit',
        ingredients: ['flour', 'egg', 'common-herb', 'rock-salt'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Soothing Herb Biscuit',
            description: 'A gentle, savory biscuit whose herbal aroma steadies the constitution.',
            effects: 'Restore 1d4 hit points and gain advantage on the next CON saving throw before the end of the short rest.',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Soothing Herb Biscuit.webp',
            craftedImage: 'assets/images/Soothing Herb Biscuit.webp'
        }
    },
    {
        id: 'mild-recovery-porridge',
        name: 'Mild Recovery Porridge',
        ingredients: ['egg', 'cream', 'birch-syrup', 'sweetleaf'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Mild Recovery Porridge',
            description: 'A warm, soothing bowl that helps the body recover without overwhelming the senses.',
            effects: 'During a short rest: restore 1d6 hit points and reduce one level of exhaustion (if applicable).',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Mild Recovery Porridge.webp',
            craftedImage: 'assets/images/Mild Recovery Porridge.webp'
        }
    },
    {
        id: 'mending-muffin',
        name: 'Mending Muffin',
        ingredients: ['flour', 'egg', 'cream', 'white-sugar'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Mending Muffin',
            description: 'A fresh, comforting muffin that feels like a small kindness baked into reality.',
            effects: 'During a short rest: heal 1d4 hit points; gain 1 temporary hit point for the next hour.',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Mending Muffin.webp',
            craftedImage: 'assets/images/Mending Muffin.webp'
        }
    },
    {
        id: 'healthy-bread-pudding',
        name: 'Healthy Bread Pudding',
        ingredients: ['flour', 'egg', 'cream', 'sweetleaf'],
        exoticIngredient: 'touch-of-love',
        result: {
            name: 'Healthy Bread Pudding',
            description: 'A warm bread pudding with a mild enchantment that makes rest feel more restorative.',
            effects: 'During a short rest: restore 1d4 hit points; if a Hit Die is spent, regain an extra Hit Die.',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Healthy Bread Pudding.webp',
            craftedImage: 'assets/images/Healthy Bread Pudding.webp'
        }
    },
    {
        id: 'dragons-fist-elixir',
        name: 'Dragon\'s Fist Elixir',
        ingredients: ['vitalium', 'phoenix-feather', 'common-herb', 'rock-salt'],
        exoticIngredient: null,
        result: {
            name: 'Dragon\'s Fist Elixir',
            description: 'A potent elixir that floods the body with martial vigor and burning focus.',
            effects: 'For 1 minute: gain bonus ki equal to proficiency bonus; unarmed strikes deal +1d4 damage (monk-friendly).',
            category: ['crafted', 'legendary'],
            image: 'assets/images/Dragon\'s Fist Elixir.webp',
            craftedImage: 'assets/images/Dragon\'s Fist Elixir.webp'
        }
    },
    {
        id: 'mystic-surge-tonic',
        name: 'Mystic Surge Tonic',
        ingredients: ['prismatic-activator', 'darkessence', 'spring-water', 'common-herb'],
        exoticIngredient: null,
        result: {
            name: 'Mystic Surge Tonic',
            description: 'A sudden arcane rush that briefly overclocks spellwork and replenishes a spark of power.',
            effects: 'For 10 minutes: once, regain one expended 1st-level spell slot OR treat your next spell as cast 1 slot level higher.',
            category: ['crafted', 'legendary'],
            image: 'assets/images/Mystic Surge Tonic.webp',
            craftedImage: 'assets/images/Mystic Surge Tonic.webp'
        }
    },
    {
        id: 'arcane-catalyst-brew',
        name: 'Arcane Catalyst Brew',
        ingredients: ['darkessence', 'flavor-matrix', 'spring-water', 'common-herb'],
        exoticIngredient: null,
        result: {
            name: 'Arcane Catalyst Brew',
            description: 'A brew infused with raw arcane insight, stabilizing a single powerful casting within the body.',
            effects: 'For the next 24 hours: cast one arcane spell up to 3rd-level without expending a spell slot (declare when consumed).',
            category: ['crafted', 'legendary'],
            image: 'assets/images/Arcane Catalyst Brew.webp',
            craftedImage: 'assets/images/Arcane Catalyst Brew.webp'
        }
    },
    {
        id: 'omni-infusion-elixir',
        name: 'Omni-Infusion Elixir',
        ingredients: ['orichalchite', 'vitalium', 'robusca', 'matrix-malachite'],
        exoticIngredient: null,
        result: {
            name: 'Omni-Infusion Elixir',
            description: 'An exotic infusion forged from rare metals and crystals, prized for its adaptable, all-purpose empowerment.',
            effects: 'For 1 hour choose one: resistance to a damage type; or +2 to all saving throws; or regain HP equal to 2d8 + CON mod. Also acts as a universal catalyst for crafting (table-use dependent).',
            category: ['crafted', 'legendary'],
            image: 'assets/images/Omni-Infusion Elixir.webp',
            craftedImage: 'assets/images/Omni-Infusion Elixir.webp'
        }
    },
    {
        id: 'omni-infusion-elixir-enhanced',
        name: 'Omni-Infusion Elixir, Enhanced',
        ingredients: ['orichalchite', 'vitalium', 'robusca', 'matrix-malachite'],
        exoticIngredient: 'prismatic-activator',
        result: {
            name: 'Omni-Infusion Elixir, Enhanced',
            description: 'An enhanced omni-infusion intensified by a legendary catalyst—versatile, potent, and sought-after by multiclass adventurers.',
            effects: 'Base effect plus: gain +2 to attack rolls OR spell attack rolls for 1 hour (your choice at consumption).',
            category: ['crafted', 'legendary'],
            image: 'assets/images/enhanced Omni-Infusion Elixir.webp',
            craftedImage: 'assets/images/enhanced Omni-Infusion Elixir.webp'
        }
    },
    {
        id: 'littlespace-lick',
        name: 'Littlespace Lick',
        ingredients: ['turbonado-sugar'],
        exoticIngredient: 'tastetanium-crystal',
        validate: function(slots) {
            // Turbonado Sugar + (any fruit or sweet herb) + Tastetanium Crystal in exotic slot
            const regularSlots = ['a', 'b', 'c', 'd']
                .map(k => slots[k])
                .filter(Boolean);

            if (regularSlots.length !== 2) return false;
            if (slots.e?.id !== 'tastetanium-crystal') return false;

            const hasTurbonado = regularSlots.some(s => s.id === 'turbonado-sugar');
            if (!hasTurbonado) return false;

            const other = regularSlots.find(s => s.id !== 'turbonado-sugar');
            if (!other) return false;

            // Allow anything "fruit-ish" / "sweet herb" by category (works with future fruit ingredients)
            const categories = Array.isArray(other.category) ? other.category : [];
            const isFoodOrBotanical = categories.includes('food') || categories.includes('botanical');
            return isFoodOrBotanical;
        },
        result: {
            name: 'Littlespace Lick',
            description: 'A vibrant crystal-studded swirl pop that\'s cute, sweet, and alarmingly magical.',
            effects: 'Restore 2d8 HP; +1 to all rolls for 1 hour; incontinence for 4 hours with an immediate potty check upon consumption.',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Littlespace Lick.webp',
            craftedImage: 'assets/images/Littlespace Lick.webp'
        }
    },
    {
        id: 'babybrain-syrup',
        name: 'Babybrain Syrup',
        ingredients: ['lunar-egg', 'sunset-essence', 'birch-syrup', 'star-sugar'],
        exoticIngredient: null,
        result: {
            name: 'Babybrain Syrup',
            description: 'A dreamy gradient syrup sparkling with tiny edible stars.',
            effects: 'As the Babybrain spell for 12 hours per dose. One recipe yields 4 doses (or 8 half-doses lasting 4 hours).',
            category: ['food', 'crafted', 'legendary'],
            image: 'assets/images/Babybrain Syrup.webp',
            craftedImage: 'assets/images/Babybrain Syrup.webp'
        }
    },
    {
        id: 'giggle-gas',
        name: 'Giggle Gas',
        ingredients: ['dreamvapor', 'defractor-prism'],
        exoticIngredient: 'prismatic-activator',
        result: {
            name: 'Giggle Gas',
            description: 'A pressurized, glittering pink gas that\'s hard to contain and harder to forget.',
            effects: 'If inhaled: DC 15 CON save or become incontinent for 1d4 days per round inhaled (cumulative). Subsequent inhalations require new saves and add duration.',
            category: ['crafted', 'essence', 'legendary'],
            image: 'assets/images/Giggle Gas.webp',
            craftedImage: 'assets/images/Giggle Gas.webp'
        }
    },
    {
        id: 'potion-of-parental-power',
        name: 'Potion of Parental Power',
        ingredients: ['dreamvapor', 'vitalocanum', 'robusca'],
        exoticIngredient: 'prismatic-activator',
        result: {
            name: 'Potion of Parental Power',
            description: 'A tall, trophy-like potion that radiates authority and rainbow-currents of prismatic power.',
            effects: 'Functions as the Parental Power spell for 4 hours per dose. Recipe yields 2 doses (or 3 on a rare Perfect Potion result).',
            category: ['crafted', 'legendary'],
            image: 'assets/images/Potion of Parental Power.webp',
            craftedImage: 'assets/images/Potion of Parental Power.webp'
        }
    },

    // Cookie + Cake set (from instructions.txt)
    {
        id: 'caramel',
        name: 'Caramel',
        ingredients: ['butter', 'white-sugar'],
        exoticIngredient: null,
        resultAmount: 1,
        result: {
            name: 'Caramel',
            description: 'Topping, treat, and all-around excellent ingredient, it has a place in many recipes, including some you wouldn\'t expect!',
            effects: 'A versatile ingredient used in many sweets (and a few surprises).',
            category: ['food', 'crafted'],
            image: 'assets/images/caramel.webp',
            craftedImage: 'assets/images/caramel.webp'
        }
    },
    {
        id: 'magicaramel',
        name: 'Magicaramel',
        ingredients: [],
        exoticIngredient: null,
        resultAmount: 1,
        validate: function(slots) {
            // Two valid combos (exactly 2 regular ingredients):
            // - Magibutter + White Sugar
            // - Turbonado Sugar + Butter
            const ids = Object.values(slots)
                .filter(slot => slot !== null)
                .map(slot => slot.id);

            if (ids.length !== 2) return false;
            const a = ids.includes('magibutter') && ids.includes('white-sugar');
            const b = ids.includes('turbonado-sugar') && ids.includes('butter');
            return a || b;
        },
        result: {
            name: 'Magicaramel',
            description: 'It\'s caramel, but magic... so it\'s better...',
            effects: 'A superior caramel with an alchemical sheen; excellent in enchanted desserts.',
            category: ['food', 'crafted'],
            image: 'assets/images/magicaramel.webp',
            craftedImage: 'assets/images/magicaramel.webp'
        }
    },
    {
        id: 'vanilla-frosting',
        name: 'Vanilla Frosting',
        ingredients: ['butter', 'white-sugar', 'cream'],
        exoticIngredient: null,
        resultAmount: 1,
        result: {
            name: 'Vanilla Frosting',
            description: 'The standard in frosting, and hard to mess up whether in the kitchen or in the lab—and darn tasty, too!',
            effects: 'A classic frosting used to elevate cakes and pies.',
            category: ['food', 'crafted'],
            image: 'assets/images/vanilla frosting.webp',
            craftedImage: 'assets/images/vanilla frosting.webp'
        }
    },
    {
        id: 'white-cake',
        name: 'White Cake',
        ingredients: ['vanilla-frosting', 'egg', 'flour', 'cream'],
        exoticIngredient: null,
        resultAmount: 6,
        result: {
            name: 'White Cake',
            description: 'Food — while it can certainly be said that it\'s plain, it\'s never dull—it\'s cake! (One craft produces 6 servings.)',
            effects: 'During a short rest: restores 1d6 HP per slice. If more than 2 servings are consumed in a short rest, make a Continence Check at the end of that rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/white cake_birefnet.webp',
            craftedImage: 'assets/images/white cake_birefnet.webp'
        }
    },
    {
        id: 'sugar-cookie',
        name: 'Sugar Cookie',
        ingredients: ['white-sugar', 'flour', 'egg', 'water'],
        exoticIngredient: null,
        resultAmount: 6,
        result: {
            name: 'Sugar Cookie',
            description: 'Food — the simplest of cookies, and a simple pleasure. (Each craft produces 6 cookies.)',
            effects: 'During a short rest: restores 1d4 HP. Consuming more than 2 cookies requires a Continence Check at the end of the short rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/sugar cookie.webp',
            craftedImage: 'assets/images/sugar cookie.webp'
        }
    },
    {
        id: 'simple-waffle-cookie',
        name: 'Simple Waffle Cookie',
        ingredients: ['white-sugar', 'flour', 'egg', 'caramel'],
        exoticIngredient: null,
        resultAmount: 6,
        result: {
            name: 'Simple Waffle Cookie',
            description: 'Food — a waffle cookie sandwiching a layer of caramel. (Each craft produces 6 cookies.)',
            effects: 'During a short rest: restores 1d4 HP, or 1d6 HP if consumed with Simple Tea (or another warm drink).',
            category: ['food', 'crafted'],
            image: 'assets/images/simple waffle cookie.webp',
            craftedImage: 'assets/images/simple waffle cookie.webp'
        }
    },
    {
        id: 'chocochipper',
        name: 'Chocochipper',
        ingredients: ['greensea-cacao', 'flour', 'egg', 'white-sugar'],
        exoticIngredient: null,
        resultAmount: 1,
        result: {
            name: 'Chocochipper',
            description: 'Food — classic and traditional—but by no means boring! Who can shame a perfect chocolate chip cookie?!',
            effects: 'During a short rest: restores 1d4 HP. Consuming more than 3 in a short rest requires a Continence Check at the end of that rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/chocochipper.webp',
            craftedImage: 'assets/images/chocochipper.webp'
        }
    },
    {
        id: 'eldritch-chocochipper',
        name: 'Eldritch Chocochipper',
        ingredients: ['turbonado-sugar', 'eldritch-cacao', 'flour', 'lunar-egg'],
        exoticIngredient: null,
        resultAmount: 1,
        result: {
            name: 'Eldritch Chocochipper',
            description: 'Food — a rare and delicious double-chocolate chip cookie that\'s extra dark and extra magical.',
            effects: 'During a short rest: restores 1d6 HP and recover either a spell slot or a limited-use feature (DM/table call). More than one cookie does not grant additional slot/feature recovery. Make a Continence Check at the end of the short rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/eldritch chocochipper.webp',
            craftedImage: 'assets/images/eldritch chocochipper.webp'
        }
    },
    {
        id: 'cookies-and-cream-pie',
        name: 'Cookies and Cream Pie',
        ingredients: ['greensea-cacao', 'cream', 'flour', 'vanilla-frosting'],
        exoticIngredient: null,
        resultAmount: 4,
        result: {
            name: 'Cookies and Cream Pie',
            description: 'A favorite for some, and a sometimes-treat for others, but undeniably delicious and rich. (Makes 4 slices per craft.)',
            effects: 'During a short rest: restores 1d8 HP. Consuming more than 1 slice requires a Continence Check at the end of the short rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/cookies and cream pie.webp',
            craftedImage: 'assets/images/cookies and cream pie.webp'
        }
    },
    {
        id: 'magic-stroopwafel',
        name: 'Magic Stroopwafel',
        ingredients: ['turbonado-sugar', 'flour', 'egg', 'magicaramel'],
        exoticIngredient: null,
        resultAmount: 4,
        result: {
            name: 'Magic Stroopwafel',
            description: 'Food — two magically infused and buttery waffle cookies sandwich a sumptuous layer of caramel. (Each craft produces 4.)',
            effects: 'During a short rest: restores 1d6 HP, or 1d12 HP if consumed with Simple Tea (or another warm drink). This enhanced effect applies only to the first Magic Stroopwafel eaten per short rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/magic stroopwafel.webp',
            craftedImage: 'assets/images/magic stroopwafel.webp'
        }
    },
    {
        id: 'magicookie',
        name: 'Magicookie',
        ingredients: ['turbonado-sugar', 'flour', 'egg', 'cream'],
        exoticIngredient: null,
        resultAmount: 4,
        result: {
            name: 'Magicookie',
            description: 'Food — the simplest of cookies, redefined with a touch of the arcane! (Each craft produces 4.)',
            effects: 'During a short rest: restores 1d8 HP. Consuming more than 1 cookie requires a Continence Check at the end of the short rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/magicookie.webp',
            craftedImage: 'assets/images/magicookie.webp'
        }
    },
    {
        id: 'simple-biscuit',
        name: 'Simple Biscuit',
        ingredients: ['white-sugar', 'vanilla', 'flour', 'water'],
        exoticIngredient: null,
        resultAmount: 10,
        result: {
            name: 'Simple Biscuit',
            description: 'Food, ingredient — it ain\'t much, but it\'s a decent treat and they keep for a long time if you bake \u2019em till they\'re extra crisp! (Each craft creates 10.)',
            effects: 'During a short rest: restores 1d2 HP. Consuming more than 4 biscuits during a short rest requires a Continence Check at the end of that rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/simple biscuit.webp',
            craftedImage: 'assets/images/simple biscuit.webp'
        }
    },
    {
        id: 'simple-tea',
        name: 'Simple Tea',
        ingredients: ['simple-herb', 'water'],
        exoticIngredient: null,
        resultAmount: 3,
        result: {
            name: 'Simple Tea',
            description: 'Food — the beverage of big-kids and adults the world over—and when sweetened it\'s the drink of basically everyone. (Each craft creates 3 servings.)',
            effects: 'During a short rest: restores 2 HP. Consuming more than one serving during a short rest requires a Continence Check at the end of that rest.',
            category: ['food', 'crafted'],
            image: 'assets/images/simple tea.webp',
            craftedImage: 'assets/images/simple tea.webp'
        }
    },

    // Giggly (prank) variants: add Giggle Gas in the exotic slot
    {
        id: 'giggly-sugar-cookie',
        name: 'Giggly Sugar Cookie',
        ingredients: ['white-sugar', 'flour', 'egg', 'water'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 6,
        result: {
            name: 'Giggly Sugar Cookie',
            description: 'Tag: Giggly. The simplest of cookies, and a simple pleasure—now with a suspiciously bubbly finish. (Each craft produces 6 cookies.)',
            effects: 'During a short rest: restores 1d4 HP. Consuming more than 2 cookies requires a Continence Check at the end of the short rest.\nGiggly effect (batch-wide): At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/sugar cookie.webp',
            craftedImage: 'assets/images/sugar cookie.webp'
        }
    },
    {
        id: 'giggly-simple-waffle-cookie',
        name: 'Giggly Simple Waffle Cookie',
        ingredients: ['white-sugar', 'flour', 'egg', 'caramel'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 6,
        result: {
            name: 'Giggly Simple Waffle Cookie',
            description: 'Tag: Giggly. A waffle cookie sandwiching a layer of caramel—now with a fizzy, giggle-inducing twist. (Each craft produces 6 cookies.)',
            effects: 'During a short rest: restores 1d4 HP, or 1d6 HP if consumed with Simple Tea (or another warm drink).\nGiggly effect (batch-wide): At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/simple waffle cookie.webp',
            craftedImage: 'assets/images/simple waffle cookie.webp'
        }
    },
    {
        id: 'giggly-chocochipper',
        name: 'Giggly Chocochipper',
        ingredients: ['greensea-cacao', 'flour', 'egg', 'white-sugar'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 1,
        result: {
            name: 'Giggly Chocochipper',
            description: 'Tag: Giggly. Classic and traditional—but by no means boring! This one\'s got a mischievous sparkle. ',
            effects: 'During a short rest: restores 1d4 HP. Consuming more than 3 in a short rest requires a Continence Check at the end of that rest.\nGiggly effect: At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/chocochipper.webp',
            craftedImage: 'assets/images/chocochipper.webp'
        }
    },
    {
        id: 'giggly-white-cake',
        name: 'Giggly White Cake',
        ingredients: ['vanilla-frosting', 'egg', 'flour', 'cream'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 6,
        result: {
            name: 'Giggly White Cake',
            description: 'Tag: Giggly. While it can certainly be said that it\'s plain, it\'s never dull—it\'s cake! Now it\'s also… suspicious. (One craft produces 6 servings.)',
            effects: 'During a short rest: restores 1d6 HP per slice. If more than 2 servings are consumed in a short rest, make a Continence Check at the end of that rest.\nGiggly effect (batch-wide): At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/white cake_birefnet.webp',
            craftedImage: 'assets/images/white cake_birefnet.webp'
        }
    },
    {
        id: 'giggly-simple-tea',
        name: 'Giggly Simple Tea',
        ingredients: ['simple-herb', 'water'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 3,
        result: {
            name: 'Giggly Simple Tea',
            description: 'Tag: Giggly. The beverage of big-kids and adults the world over—this batch bubbles with mischief. (Each craft creates 3 servings.)',
            effects: 'During a short rest: restores 2 HP. Consuming more than one serving during a short rest requires a Continence Check at the end of that rest.\nGiggly effect (batch-wide): At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/simple tea.webp',
            craftedImage: 'assets/images/simple tea.webp'
        }
    },
    {
        id: 'giggly-health-potion',
        name: 'Gigglelixir',
        ingredients: ['vitalocanum', 'water', 'white-sugar'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 1,
        result: {
            name: 'Gigglelixir',
            description: 'Tag: Giggly. A standard healing draught—sweetened and supernaturally bubbly in a way that feels… ominously playful.',
            effects: 'Normal healing effect (as your table\'s Health Potion).\nGiggly effect: At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['crafted', 'essence', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/gigglelixir.webp',
            craftedImage: 'assets/images/gigglelixir.webp'
        }
    },
    {
        id: 'giggly-vanilla-ice-cream',
        name: 'Giggly Vanilla Ice Cream',
        ingredients: ['cream', 'white-sugar', 'egg', 'vanilla'],
        exoticIngredient: 'giggle-gas',
        resultAmount: 1,
        result: {
            name: 'Giggly Vanilla Ice Cream',
            description: 'Tag: Giggly. The tried-and-true classic, now with tiny effervescent pops that make you smile… and maybe regret it.',
            effects: 'Restores 6HP, 8 if savored during a short rest.\nGiggly effect: At the end of the short rest, roll 1d2. On a 2, nothing happens beyond normal restoration. On a 1, the user suffers a failed Continence check (treated as a Critical Failure/Natural 1) at the end of the short rest.',
            category: ['food', 'crafted', 'giggly'],
            nameColor: '#ff69b4',
            image: 'assets/images/VanillaIceCreamSMALL.webp',
            craftedImage: 'assets/images/VanillaIceCream.webp',
            size: {
                width: 128,
                height: 128
            }
        }
    }
];

// Update findMatchingRecipe to handle recipe validation better
function findMatchingRecipe(slotContents) {
    console.group('Recipe Matching');
    console.log('Checking slots:', slotContents);

    // Get all matching recipes instead of just the first one
    const matchingRecipes = recipes.filter(recipe => {
        if (recipe.validate) {
            return recipe.validate(slotContents);
        }

        // Standard ingredient matching (must match exact count)
        const slotArray = Object.values(slotContents).filter(slot => slot !== null);
        const requiredCount = recipe.ingredients.length + (recipe.exoticIngredient ? 1 : 0);
        if (slotArray.length !== requiredCount) {
            return false;
        }
        const hasAllIngredients = recipe.ingredients.every(
            ingId => slotArray.some(slot => slot.id === ingId)
        );
        const matchesExotic = recipe.exoticIngredient ?
            slotContents.e?.id === recipe.exoticIngredient :
            !slotContents.e;

        return hasAllIngredients && matchesExotic;
    });

    if (matchingRecipes.length > 0) {
        // Sort by complexity (more ingredients = higher priority)
        matchingRecipes.sort((a, b) => {
            const complexityA = a.ingredients.length + (a.exoticIngredient ? 1 : 0);
            const complexityB = b.ingredients.length + (b.exoticIngredient ? 1 : 0);
            return complexityB - complexityA;
        });

        console.log('Found recipe:', matchingRecipes[0].id);
        console.groupEnd();
        return matchingRecipes[0];
    }

    console.log('No recipe found');
    console.groupEnd();
    return null;
}

// Fix recipe preview check
function isRecipeComplete(slots, recipe) {
    if (recipe.validate) {
        return recipe.validate(slots);
    }

    const slotArray = Object.values(slots).filter(slot => slot !== null);
    const hasAllIngredients = recipe.ingredients.every(
        ingId => slotArray.some(slot => slot.id === ingId)
    );
    const matchesExotic = recipe.exoticIngredient ?
        slots.e?.id === recipe.exoticIngredient :
        !slots.e;

    return hasAllIngredients && matchesExotic;
}

function displayResult(result) {
    // ...existing code...
    const img = document.createElement('img');
    // Use craftedImage for inventory slots if it exists
    img.src = slotContents ? (result.craftedImage || result.image) : result.image;
    // ...existing code...
}

// ...existing code...

function checkForDiscoveredRecipe() {
    console.group('Check for Recipe Preview');
    const recipe = findMatchingRecipe(slotContents);
    const resultChamber = document.getElementById('result-chamber');

    // Get or create preview box
    let previewBox = document.querySelector('.recipe-preview');
    if (!previewBox) {
        previewBox = document.createElement('div');
        previewBox.className = 'recipe-preview';
        resultChamber.parentNode.insertBefore(previewBox, resultChamber);
    }

    // Clear previous content
    resultChamber.innerHTML = '';
    previewBox.innerHTML = '';
    previewBox.style.display = 'none';

    if (recipe) {
        console.log('Found recipe:', recipe.id);
        console.log('Recipe is discovered:', !!discoveredRecipes[recipe.id]);
        
        // Show preview if recipe is valid and discovered
        if (discoveredRecipes[recipe.id] && isRecipeComplete(slotContents, recipe)) {
            previewBox.style.display = 'flex';
            
            const img = document.createElement('img');
            img.src = recipe.result.image;
            img.alt = recipe.result.name;
            previewBox.appendChild(img);
            
            // Add tooltip and visual feedback
            previewBox.title = `Click Craft to create: ${recipe.result.name}`;
            previewBox.style.opacity = '1';
            previewBox.style.cursor = 'pointer';
        }
    }

    console.groupEnd();
}

// ...existing code...
